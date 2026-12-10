// covers-insp: FR-014, SC-006
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "../../..");

describe("the package documentation", () => {
  const readme = readdirSync(join(pkg, "docs")).sort().map((f) => readFileSync(join(pkg, "docs", f), "utf8")).join("\n");
  const section = readme.slice(readme.indexOf("## Inspecting a stored graph"), readme.indexOf("## Observing a client"));

  it("describes the option, the diagnostics, the refused calls and the one-holder limit", () => {
    for (const word of [
      "inspect: { store:", "listGraphs()", "read-only open", "does not seed, migrate or reset", "catalog",
      "store-missing", "store-locked", "unavailable", "store-unreadable", "whenLocked", "\"wait\"", "\"fail\"",
      "addScoped", "dropScope", "resetApplication", "importApplication", "exportApplication", "readOnly: true",
      "One holder at a time", "makes the owning application wait", "not offered",
    ]) expect(section, word).toContain(word);
  });
});

describe("the trace check", () => {
  it("passes statically when every requirement of the specification is tagged", () => {
    const run = spawnSync("npx", ["tsx", "tests/inspect/trace/check-trace-inspect.ts", "--static"], { cwd: pkg, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
  });
});
