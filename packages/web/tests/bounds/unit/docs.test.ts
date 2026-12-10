// covers-bnd: FR-001, FR-007, SC-004
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "../../..");

describe("the package documentation", () => {
  const readme = readdirSync(join(pkg, "docs")).sort().map((f) => readFileSync(join(pkg, "docs", f), "utf8")).join("\n");
  const section = readme.slice(readme.indexOf("## Bounds on a statement call"), readme.indexOf("## Telling statements apart"));

  it("describes the null timeout, maxWaitMs, what promotion does not do and the caution", () => {
    for (const word of ["timeoutMs: null", "stop()", "visitorTimeoutMs", "maxWaitMs", 'priority: "low"', "cannot interrupt", "per statement", "bounded delay, not no delay", "unbounded"]) {
      expect(section, word).toContain(word);
    }
  });
});

describe("the trace check", () => {
  it("passes statically: every requirement and success criterion is tagged", () => {
    const run = spawnSync("pnpm", ["exec", "tsx", "tests/bounds/trace/check-trace-bounds.ts", "--static"], { cwd: pkg, encoding: "utf8" });
    expect(run.stdout + run.stderr).toMatch(/trace:/);
    expect(run.status, run.stderr).toBe(0);
  });
});
