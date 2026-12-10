// covers-docs: FR-020, FR-021, FR-022, FR-023, FR-024, FR-025, SC-008
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assembleSections, chooseReleases } from "../assemble.js";
import { componentsUsed, validateSection } from "../sections.js";
import { repoRoot } from "../../release/lib/workspace.js";

const COMPONENTS = ["Callout", "PackageLink"];
const page = (title: string, order: number, body = "Text.") => `---\ntitle: ${title}\norder: ${order}\n---\n\n${body}\n`;

function git(root: string, ...args: string[]): void {
  execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" });
}

/** A temporary repository with one package whose docs are written per release and tagged. */
function fixture(): { root: string; release: (version: string, docs: Record<string, string> | null) => void } {
  const root = mkdtempSync(join(tmpdir(), "docs-asm-"));
  git(root, "init", "-q");
  const dir = join(root, "packages/web");
  mkdirSync(join(dir, "docs"), { recursive: true });
  return {
    root,
    release(version, docs) {
      writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@relate/contrib-web", version }));
      execFileSync("rm", ["-rf", join(dir, "docs")]);
      mkdirSync(join(dir, "docs"), { recursive: true });
      for (const [f, t] of Object.entries(docs ?? { "keep.txt": "x" })) writeFileSync(join(dir, "docs", f), t);
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", version, "--allow-empty");
      git(root, "tag", `@relate/contrib-web@${version}`);
    },
  };
}
const out = () => mkdtempSync(join(tmpdir(), "docs-out-"));

describe("choosing releases", () => {
  it("takes the newest and the newest of the previous minor; below 1.0 a minor is the 0.x number", () => {
    const p = "@relate/contrib-web@";
    const tags = ["0.1.0", "0.1.8", "0.1.2", "0.2.0", "0.2.3", "0.3.0-beta.1"].map((v) => p + v);
    expect(chooseReleases(p, tags).map((r) => r.version)).toEqual(["0.1.8", "0.2.3"]);
    expect(chooseReleases(p, ["0.1.0", "0.1.8"].map((v) => p + v)).map((r) => r.version)).toEqual(["0.1.8"]);
    expect(chooseReleases(p, [])).toEqual([]);
  });
});

describe("section files", () => {
  it("need a title and an order, and only the published components", () => {
    expect(validateSection("a.md", page("A", 1), COMPONENTS).ok).toBe(true);
    expect(validateSection("a.md", "no front matter", COMPONENTS)).toMatchObject({ ok: false });
    expect(validateSection("a.md", "---\norder: 1\n---\nx", COMPONENTS)).toMatchObject({ ok: false, reason: expect.stringContaining("title") });
    expect(validateSection("a.md", "---\ntitle: A\n---\nx", COMPONENTS)).toMatchObject({ ok: false, reason: expect.stringContaining("order") });
    const bad = validateSection("a.md", page("A", 1, "<Chart data={1} />"), COMPONENTS);
    expect(bad).toMatchObject({ ok: false, reason: expect.stringContaining("<Chart>") });
    expect(componentsUsed("```\n<Chart />\n```\n<Callout>x</Callout>")).toEqual(["Callout"]);
  });
});

describe("assembling sections", () => {
  it("takes a section from the docs at the release tag", () => {
    const f = fixture();
    f.release("0.1.0", { "a.md": page("Old", 1) });
    f.release("0.1.1", { "a.md": page("New", 1), "b.md": page("Second", 2) });
    const o = out();
    const r = assembleSections({ root: f.root, out: o, components: COMPONENTS });
    expect(r.failures).toEqual([]);
    const web = r.sections.filter((s) => s.slug === "web");
    expect(web).toHaveLength(1);
    expect(web[0]).toMatchObject({ version: "0.1.1", tag: "@relate/contrib-web@0.1.1", unreleased: false });
    expect(web[0]!.pages.map((p) => p.title)).toEqual(["New", "Second"]);
    expect(readFileSync(join(o, "web/0.1.1/a.md"), "utf8")).toContain("New");
  });

  it("takes the section from the working tree, labelled unreleased, when the newest tag has no docs", () => {
    const f = fixture();
    f.release("0.1.0", null);
    writeFileSync(join(f.root, "packages/web/docs/guide.md"), page("Guide", 1));
    const r = assembleSections({ root: f.root, out: out(), components: COMPONENTS });
    expect(r.sections[0]).toMatchObject({ version: "0.1.0", tag: null, unreleased: true });
  });

  it("includes the previous minor's newest release, each section naming its version", () => {
    const f = fixture();
    f.release("0.1.0", { "a.md": page("A", 1) });
    f.release("0.1.1", { "a.md": page("A1", 1) });
    f.release("0.2.0", { "a.md": page("A2", 1) });
    const r = assembleSections({ root: f.root, out: out(), components: COMPONENTS });
    expect(r.sections.map((s) => s.version).sort()).toEqual(["0.1.1", "0.2.0"]);
  });

  it("reports a failing section, with package, tag and reason, and keeps the last good one", () => {
    const f = fixture();
    f.release("0.1.0", { "a.md": page("Good", 1) });
    const o = out();
    assembleSections({ root: f.root, out: o, components: COMPONENTS });
    const before = readFileSync(join(o, "web/0.1.0/a.md"), "utf8");
    // the same tag read with a components list that no longer allows what it uses
    f.release("0.1.1", { "a.md": page("Bad", 1, "<Chart />") });
    const r = assembleSections({ root: f.root, out: o, components: COMPONENTS });
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatchObject({ package: "@relate/contrib-web", tag: "@relate/contrib-web@0.1.1" });
    expect(r.failures[0]!.reason).toContain("<Chart>");
    expect(existsSync(join(o, "web/0.1.1"))).toBe(false);
    expect(readFileSync(join(o, "web/0.1.0/a.md"), "utf8")).toBe(before);
    expect(JSON.parse(readFileSync(join(o, "report.json"), "utf8")).failures).toHaveLength(1);
  });

  it("is no part of any release job and leaves the release gate alone", () => {
    for (const w of ["release.yml", "engine-release.yml", "after-release.yml"]) {
      const text = readFileSync(join(repoRoot(), ".github/workflows", w), "utf8");
      expect(text).not.toMatch(/docs:assemble|scripts\/docs\/assemble/);
    }
    const gate = readFileSync(join(repoRoot(), "scripts/release/release-gate.ts"), "utf8");
    expect(gate).not.toMatch(/scripts\/docs|docs:|assemble/);
  });
});
