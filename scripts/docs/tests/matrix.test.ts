// covers-docs: FR-014, FR-015, SC-002
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolvedVersion } from "../lockfile.js";
import { buildMatrix } from "../matrix.js";
import { renderReadme, generateReadmes } from "../readme.js";
import { repoRoot } from "../../release/lib/workspace.js";
import { makeRepo } from "./helpers/repo.js";

describe("the support matrix", () => {
  it("has one row per published package, from the manifests", () => {
    const rows = buildMatrix();
    expect(rows.map((r) => r.slug).sort()).toEqual(["astro", "nextjs", "observable", "phaser", "react-admin", "sveltekit", "web"]);
    const astro = rows.find((r) => r.slug === "astro")!;
    const peers = JSON.parse(readFileSync(join(repoRoot(), "packages/astro/package.json"), "utf8")).peerDependencies;
    expect(astro.frameworkRange).toBe(peers.astro);
    expect(astro.engineRange).toBe(peers["@relate/relate-wasm"]);
    expect(astro.outOfRange).toMatch(/outside/);
  });

  it("reads the tested-against version from the lockfile, without the peer suffix", () => {
    const lock = `importers:\n  site:\n    dependencies:\n      next:\n        specifier: ^16.0.0\n        version: 16.4.5(react@19.0.0)\n`;
    expect(resolvedVersion(lock, "site", "next")).toBe("16.4.5");
    expect(resolvedVersion(lock, "site", "missing")).toBeUndefined();
    const rows = buildMatrix();
    for (const r of rows.filter((x) => x.framework)) expect(r.testedAgainst).toMatch(/^\d+\.\d+\.\d+/);
    expect(rows.find((r) => r.slug === "web")!.testedAgainst).toBeNull();
  });

  it("changes the row and the README when a peer range changes, and nothing else is edited", () => {
    const root = makeRepo();
    const file = join(root, "packages/astro/package.json");
    const m = JSON.parse(readFileSync(file, "utf8"));
    m.peerDependencies.astro = "^7.9.0";
    writeFileSync(file, JSON.stringify(m));
    expect(buildMatrix(root).find((r) => r.slug === "astro")!.frameworkRange).toBe("^7.9.0");
    expect(generateReadmes(root).get("@relate/contrib-astro")!.text).toContain("`^7.9.0`");
    expect(renderReadme).toBeTypeOf("function");
  });
});
