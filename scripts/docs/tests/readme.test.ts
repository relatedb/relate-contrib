// covers-docs: FR-016, FR-017, FR-018, FR-019, SC-003, SC-004, SC-006
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkReadmes } from "../check-readmes.js";
import { generateReadmes } from "../readme.js";
import { repoRoot } from "../../release/lib/workspace.js";
import { makeRepo } from "./helpers/repo.js";

const NAMES = ["@relate/contrib-web", "@relate/contrib-astro", "@relate/contrib-nextjs", "@relate/contrib-observable", "@relate/contrib-sveltekit", "@relate/contrib-react-admin", "@relate/contrib-phaser"];
const headings = (t: string) => t.split("\n").filter((l) => l.startsWith("## "));

describe("generated READMEs", () => {
  it("are committed as generated (the repository passes its own check)", () => {
    expect(checkReadmes(repoRoot())).toEqual([]);
  });

  it("carry every part of the template, in the same order for all seven packages", () => {
    const out = generateReadmes(repoRoot());
    const first = headings(out.get(NAMES[0]!)!.text);
    expect(first).toEqual(["## Install", "## Example", "## Supported versions", "## Documentation and help"]);
    for (const n of NAMES) expect(headings(out.get(n)!.text)).toEqual(first);
  });

  it("name the install command with peers, the matrix row and the links", () => {
    const t = generateReadmes(repoRoot()).get("@relate/contrib-nextjs")!.text;
    expect(t).toMatch(/npm install @relate\/contrib-nextjs .*next react/);
    expect(t).toContain("Tested against");
    for (const link of ["Documentation:", "Examples:", "Changelog:", "Questions and bugs:"]) expect(t).toContain(link);
  });

  it("fail, naming the package and the file, when an author file is missing or empty", () => {
    const root = makeRepo();
    rmSync(join(root, "packages/phaser/docs/example.md"));
    writeFileSync(join(root, "packages/web/docs/description.md"), "  \n");
    const findings = checkReadmes(root);
    expect(findings[0]!.detail).toMatch(/@relate\/contrib-/);
    expect(findings[0]!.detail).toMatch(/docs\/(example|description)\.md is (missing|empty)/);
  });

  it("are caught by the release check on a hand edit, for each of the seven packages", () => {
    for (const folder of ["web", "astro", "nextjs", "observable", "sveltekit", "react-admin", "phaser"]) {
      const root = makeRepo();
      const file = join(root, "packages", folder, "README.md");
      writeFileSync(file, `${readFileSync(file, "utf8")}\nA hand edit.\n`);
      const f = checkReadmes(root);
      expect(f).toHaveLength(1);
      expect(f[0]!.detail).toMatch(new RegExp(`packages/${folder}/README.md differs .*line \\d+`));
    }
  });

  it("lose no sentence of the previous READMEs: each is in the generated README or in the package's docs/", () => {
    const fixtures = join(fileURLToPath(new URL(".", import.meta.url)), "fixtures/old-readmes");
    const out = generateReadmes(repoRoot());
    const norm = (s: string) => s.replace(/\]\([^)]*\)/g, "]").replace(/\s+/g, " ").replace(/[`*_]/g, "");
    for (const n of NAMES) {
      const slug = n.replace("@relate/contrib-", "");
      const pkgDir = join(repoRoot(), "packages", slug);
      const haystack = norm([out.get(n)!.text, ...readdirSync(join(pkgDir, "docs")).map((f) => readFileSync(join(pkgDir, "docs", f), "utf8"))].join("\n"));
      const old = readFileSync(join(fixtures, `${slug}.md`), "utf8").replace(/```[\s\S]*?```/g, "");
      const lost = old
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => norm(s).trim())
        .filter((s) => s.length > 30 && !s.startsWith("#") && !s.startsWith("|") && !s.startsWith("<!--"))
        .filter((s) => !haystack.includes(s));
      expect(lost, `${n}: sentences not found`).toEqual([]);
    }
  });
});
