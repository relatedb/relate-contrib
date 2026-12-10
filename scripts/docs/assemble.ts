// Section assembly (FR-021 to FR-025, ADR-014 2.5): for each package, the documentation of its newest release and of the newest
// release of its previous minor, taken from the package's docs/ directory at the release tag; from the working tree, labelled
// unreleased, when the newest tag has none. A section that fails is reported and the last good copy in the output is kept.
// Not part of any release job.
//
// usage: tsx scripts/docs/assemble.ts [--out docs-site/.sections]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { validateSection } from "./sections.js";
import { slugOf } from "./lib/site.js";
import { loadPackages, repoRoot, type Pkg } from "../release/lib/workspace.js";

export interface GitRunner {
  /** Every tag that starts with the prefix. */
  listTags(prefix: string): string[];
  /** The file paths (repository-relative) under a directory at a tag. */
  files(tag: string, dir: string): string[];
  /** One file's text at a tag. */
  show(tag: string, path: string): string;
}

export function gitRunner(root: string): GitRunner {
  const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return {
    listTags: (prefix) => git("tag", "--list", `${prefix}*`).split("\n").filter(Boolean),
    files: (tag, dir) => git("ls-tree", "-r", "--name-only", tag, "--", dir).split("\n").filter(Boolean),
    show: (tag, path) => git("show", `${tag}:${path}`),
  };
}

export interface SectionInfo {
  package: string;
  slug: string;
  version: string;
  tag: string | null;
  unreleased: boolean;
  /** The pages, in order. */
  pages: { file: string; title: string; order: number }[];
}
export interface Failure {
  package: string;
  tag: string;
  reason: string;
}
export interface AssembleReport {
  sections: SectionInfo[];
  failures: Failure[];
}

/** The two files a package's README is generated from; they are not pages of its section. */
export const README_SOURCES = new Set(["description.md", "example.md"]);
const isPage = (p: string): boolean => p.endsWith(".md") && !README_SOURCES.has(basename(p));

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
interface Release {
  tag: string;
  version: string;
  n: [number, number, number];
}
const cmp = (a: Release, b: Release): number => a.n[0] - b.n[0] || a.n[1] - b.n[1] || a.n[2] - b.n[2];
const line = (r: Release): string => `${r.n[0]}.${r.n[1]}`;

/** The newest release, and the newest of the previous minor line (below 1.0 a line is `0.x`), when there is one. */
export function chooseReleases(prefix: string, tags: string[]): Release[] {
  const releases: Release[] = [];
  for (const tag of tags) {
    const m = SEMVER.exec(tag.slice(prefix.length));
    if (m) releases.push({ tag, version: tag.slice(prefix.length), n: [Number(m[1]), Number(m[2]), Number(m[3])] });
  }
  releases.sort(cmp);
  const newest = releases.at(-1);
  if (!newest) return [];
  const previous = releases.filter((r) => line(r) !== line(newest)).at(-1);
  return previous ? [previous, newest] : [newest];
}

function writeSection(dest: string, files: { file: string; title: string; order: number; text: string }[], info: SectionInfo): void {
  const tmp = `${dest}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  for (const f of files) writeFileSync(join(tmp, f.file), f.text);
  writeFileSync(join(tmp, "section.json"), `${JSON.stringify(info, null, 2)}\n`);
  rmSync(dest, { recursive: true, force: true });
  renameSync(tmp, dest);
}

export function assembleSections(opts: { root: string; out: string; components: string[]; git?: GitRunner }): AssembleReport {
  const git = opts.git ?? gitRunner(opts.root);
  const report: AssembleReport = { sections: [], failures: [] };
  for (const pkg of loadPackages(opts.root)) {
    const slug = slugOf(pkg.name);
    const prefix = `${pkg.name}@`;
    const releases = chooseReleases(prefix, git.listTags(prefix));
    const newest = releases.at(-1);
    const build = (label: { tag: string | null; version: string }, read: () => { file: string; text: string }[]): void => {
      const tag = label.tag ?? "main";
      try {
        const sources = read();
        if (!sources.length) throw new Error("it has no documentation files");
        const checked = sources.map((s) => {
          const v = validateSection(s.file, s.text, opts.components);
          if (!v.ok) throw new Error(v.reason);
          return { file: s.file, title: v.section.title, order: v.section.order, text: s.text };
        });
        checked.sort((a, b) => a.order - b.order || a.file.localeCompare(b.file));
        const info: SectionInfo = { package: pkg.name, slug, version: label.version, tag: label.tag, unreleased: label.tag === null, pages: checked.map(({ file, title, order }) => ({ file, title, order })) };
        writeSection(join(opts.out, slug, label.tag === null ? `${label.version}-unreleased` : label.version), checked, info);
        report.sections.push(info);
      } catch (e) {
        report.failures.push({ package: pkg.name, tag, reason: (e as Error).message });
        const kept = join(opts.out, slug, label.tag === null ? `${label.version}-unreleased` : label.version, "section.json");
        if (existsSync(kept)) report.sections.push(JSON.parse(readFileSync(kept, "utf8")) as SectionInfo);
      }
    };
    const fromTag = (r: Release) => () => {
      const dir = `${pkg.folder}/docs`;
      return git.files(r.tag, dir).filter(isPage).map((p) => ({ file: basename(p), text: git.show(r.tag, p) }));
    };
    const hasDocsAt = (r: Release): boolean => git.files(r.tag, `${pkg.folder}/docs`).some(isPage);
    for (const r of releases) {
      if (r === newest && !hasDocsAt(r)) {
        build({ tag: null, version: pkg.manifest.version ?? r.version }, () => workingTree(pkg));
      } else if (hasDocsAt(r)) {
        build({ tag: r.tag, version: r.version }, fromTag(r));
      }
    }
    if (!releases.length) build({ tag: null, version: pkg.manifest.version ?? "0.0.0" }, () => workingTree(pkg));
  }
  mkdirSync(opts.out, { recursive: true });
  writeFileSync(join(opts.out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

function workingTree(pkg: Pkg): { file: string; text: string }[] {
  const dir = join(pkg.dir, "docs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(isPage).map((f) => ({ file: f, text: readFileSync(join(dir, f), "utf8") }));
}

function main(): void {
  const root = repoRoot();
  const args = process.argv.slice(2);
  const out = args[args.indexOf("--out") + 1] && args.includes("--out") ? join(root, args[args.indexOf("--out") + 1]!) : join(root, "docs-site/.sections");
  const { components } = JSON.parse(readFileSync(join(root, "docs-site/components.json"), "utf8")) as { components: string[] };
  const report = assembleSections({ root, out, components });
  for (const f of report.failures) console.error(`assemble: ${f.package} at ${f.tag}: ${f.reason}`);
  console.log(`assemble: ${report.sections.length} sections, ${report.failures.length} failed`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
