import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import matrix from "../data/matrix.json";

export const MAIN_SITE = "https://relatedb.ai/";
export const REPO = "https://github.com/relatedb/relate-contrib";

/** A path under the base path: `href("packages/web/")` is `/relate-contrib/packages/web/` at a sub-path base and `/packages/web/` at a root base. */
export function href(path = ""): string {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
  return `${base}${path.replace(/^\//, "")}`;
}

export interface MatrixRow {
  package: string;
  slug: string;
  version: string;
  engineRange: string | null;
  coreRange: string | null;
  framework: string | null;
  frameworkRange: string | null;
  testedAgainst: string | null;
  outOfRange: string;
}
export const rows = matrix as MatrixRow[];

export interface SectionInfo {
  package: string;
  slug: string;
  version: string;
  tag: string | null;
  unreleased: boolean;
  pages: { file: string; title: string; order: number }[];
}

const sectionsDir = join(process.cwd(), ".sections");

/** Every assembled section (scripts/docs/assemble.ts writes them), newest first within a package. */
export function sections(): SectionInfo[] {
  if (!existsSync(sectionsDir)) return [];
  const out: SectionInfo[] = [];
  for (const slug of readdirSync(sectionsDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const v of readdirSync(join(sectionsDir, slug.name), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.endsWith(".tmp"))) {
      const f = join(sectionsDir, slug.name, v.name, "section.json");
      if (existsSync(f)) out.push(JSON.parse(readFileSync(f, "utf8")) as SectionInfo);
    }
  }
  return out;
}

export const pageSlug = (file: string): string => file.replace(/\.md$/, "");
/** The directory name of a section under .sections. */
export const sectionDir = (s: SectionInfo): string => (s.unreleased ? `${s.version}-unreleased` : s.version);
/** The section a package's own pages show: the unreleased one when there is one, else the newest release. */
export function currentSection(slug: string): SectionInfo | undefined {
  const mine = sections().filter((s) => s.slug === slug);
  return mine.find((s) => s.unreleased) ?? mine.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
}
