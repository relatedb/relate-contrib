// covers-sr: FR-016
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../lib/workspace.js";

describe("the traceability check of the staged release", () => {
  it("finds every requirement and success criterion tagged", () => {
    const out = execFileSync("pnpm", ["exec", "tsx", "scripts/release/trace/check-trace-staged.ts", "--static"], { cwd: repoRoot(), encoding: "utf8" });
    expect(out).toContain("are tagged");
  });
  it("reports an id that no test tags", () => {
    let message = "";
    try {
      execFileSync("pnpm", ["exec", "tsx", "scripts/release/trace/check-trace-staged.ts", "--static"], { cwd: repoRoot(), encoding: "utf8", stdio: "pipe", env: { ...process.env, TRACE_SPEC: join(repoRoot(), "scripts/release/tests/fixtures/untagged-spec.md") } });
    } catch (err) {
      message = String((err as { stderr?: string }).stderr);
    }
    expect(message).toContain("FR-999 has no test tagged covers-sr");
  });
});
