// covers-sr: FR-003, FR-006, FR-007, FR-010, SC-001, SC-003
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { repoRoot } from "../lib/workspace.js";

const text = (n: string) => readFileSync(join(repoRoot(), ".github/workflows", n), "utf8");
const load = (n: string) => YAML.parse(text(n)) as Record<string, any>;

describe("the after-release workflow", () => {
  const wf = load("after-release.yml");
  it("runs hourly and by hand, one run at a time", () => {
    expect(Object.keys(wf["on"]).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(wf["on"].schedule[0].cron).toMatch(/^\d+ \* \* \* \*$/);
    expect(wf["concurrency"]["cancel-in-progress"]).toBe(false);
  });
  it("has only the permissions it needs, no credential for the registry, and no secret but the workflow token", () => {
    expect(wf["jobs"].reconcile.permissions).toEqual({ contents: "write", issues: "write" });
    expect(text("after-release.yml")).not.toContain("id-token");
    expect(text("after-release.yml")).not.toMatch(/secrets\.(?!GITHUB_TOKEN)/);
    expect(text("after-release.yml")).not.toContain("NPM_TOKEN");
  });
  it("reports each failure through the shared failure reporter, not by creating a Release", () => {
    const steps: any[] = wf["jobs"].report.steps;
    expect(steps.some((s) => s.uses === "./.github/actions/report-failure")).toBe(true);
    expect(wf["jobs"].report.needs).toBe("reconcile");
  });
});

describe("the release workflow publishes directly", () => {
  const wf = load("release.yml");
  it("publishes with the publish script, not the staging script (specs/017)", () => {
    const publish = JSON.stringify(wf["jobs"].publish);
    expect(publish).toContain("publish-package.ts");
    expect(publish).not.toContain("stage-publish.ts");
    expect(text("release.yml")).not.toMatch(/npm publish/);
  });
  it("keeps publishing behind a real run, the environment and the gate; a rehearsal holds no id-token or environment", () => {
    expect(wf["jobs"].publish.if).toBe("needs.resolve.outputs.real == 'true'");
    expect(wf["jobs"].publish.needs).toEqual(["resolve", "checks", "gate"]);
    expect(wf["jobs"].publish.environment).toBe("npm-publish");
    expect(wf["permissions"]).toEqual({ contents: "read" });
    for (const job of ["resolve", "checks", "wait", "gate"]) expect(JSON.stringify(wf["jobs"][job].permissions ?? {})).not.toContain("id-token");
  });
  it("waits for the peers only in a real run, before the gate, and leaves the gate as it was", () => {
    expect(wf["jobs"].wait.if).toBe("needs.resolve.outputs.real == 'true'");
    expect(wf["jobs"].gate.needs).toEqual(["resolve", "checks", "wait"]);
    const steps: any[] = wf["jobs"].gate.steps;
    const names = steps.map((s) => s.name ?? "");
    expect(names.some((n) => n.includes("release gate"))).toBe(true);
    expect(JSON.stringify(wf["jobs"].wait)).toContain("wait-peers.ts");
  });
});
