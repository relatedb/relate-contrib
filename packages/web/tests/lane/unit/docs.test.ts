// covers-lane: FR-005, SC-004
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "../../..");

describe("the package documentation", () => {
  const readme = readdirSync(join(pkg, "docs")).sort().map((f) => readFileSync(join(pkg, "docs", f), "utf8")).join("\n");
  const section = readme.slice(readme.indexOf("## Background statements"), readme.indexOf("## Observing a client"));

  it("describes the option, that it is not preemption, the timeout caution and the event field", () => {
    for (const word of ['priority: "low"', "It is not preemption", "cannot be stopped", "No aging", "timeoutMs", "discards a graph held in memory", "statement` event", "priority: \"low\""]) {
      expect(section, word).toContain(word);
    }
  });
});

describe("the trace check", () => {
  it("passes statically when every requirement of the specification is tagged", () => {
    const run = spawnSync("npx", ["tsx", "tests/lane/trace/check-trace-lane.ts", "--static"], { cwd: pkg, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
  });
});
