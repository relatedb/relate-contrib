// covers-attr: FR-001, FR-010, SC-006
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "../../..");

describe("the package documentation", () => {
  const readme = readFileSync(join(pkg, "README.md"), "utf8");
  const section = readme.slice(readme.indexOf("## Telling statements apart"), readme.indexOf("## Observing a client"));

  it("describes the label, the id, the revision and generation, and the cause with its four values", () => {
    for (const word of ["label", "`id`", "revision", "generation", "cause", '"stopped"', '"timeout"', '"trap"', '"worker-error"', "Re-sending pending reads is not done", "never overwritten"]) {
      expect(section, word).toContain(word);
    }
  });
});

describe("the trace check", () => {
  it("passes statically: every requirement and success criterion is tagged", () => {
    const run = spawnSync("pnpm", ["exec", "tsx", "tests/attribution/trace/check-trace-attribution.ts", "--static"], { cwd: pkg, encoding: "utf8" });
    expect(run.stdout + run.stderr).toMatch(/trace:/);
    expect(run.status, run.stderr).toBe(0);
  });
});
