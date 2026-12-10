// covers-docs: FR-026
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../../release/lib/workspace.js";

const run = (env: Record<string, string> = {}) =>
  spawnSync("pnpm", ["exec", "tsx", "scripts/docs/trace/check-trace.ts", "--static"], { cwd: repoRoot(), encoding: "utf8", env: { ...process.env, ...env } });

describe("the traceability check", () => {
  it("passes when every requirement and success criterion is tagged", () => {
    const r = run();
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  it("reports an id that no test names", () => {
    const spec = join(mkdtempSync(join(tmpdir(), "docs-trace-")), "spec.md");
    writeFileSync(spec, "- **FR-001**: x\n- **FR-099**: y\n");
    const r = run({ TRACE_SPEC: spec });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("FR-099");
  });
});
