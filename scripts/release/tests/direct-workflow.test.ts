// covers-dp: FR-001, FR-003, FR-004, SC-001, SC-002
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { repoRoot } from "../lib/workspace.js";

const text = readFileSync(join(repoRoot(), ".github/workflows/release.yml"), "utf8");
const wf = YAML.parse(text) as Record<string, any>;

describe("the release workflow publishes directly", () => {
  it("publishes the packed tarball and never stages (FR-001)", () => {
    expect(text).toContain("publish-package.ts --tarball");
    expect(text).not.toMatch(/stage-publish|npm stage/);
  });

  it("publishes only in a real run, after the checks and the gate, with no stored token (FR-003)", () => {
    const job = wf["jobs"].publish;
    expect(job.if).toBe("needs.resolve.outputs.real == 'true'");
    expect(job.needs).toEqual(expect.arrayContaining(["checks", "gate"]));
    expect(text).not.toMatch(/NODE_AUTH_TOKEN|NPM_TOKEN|secrets\.NPM/);
  });

  it("runs the publish job, and only it, in the npm-publish environment with the id-token permission (FR-004, SC-002)", () => {
    for (const [name, job] of Object.entries<any>(wf["jobs"])) {
      if (name === "publish") {
        expect(job.environment).toBe("npm-publish");
        expect(job.permissions["id-token"]).toBe("write");
      } else {
        expect(job.environment).toBeUndefined();
        expect(JSON.stringify(job.permissions ?? {})).not.toContain("id-token");
      }
    }
    expect(wf["permissions"]).toEqual({ contents: "read" });
  });

  it("leaves no step between the reviewer's approval and a public version (SC-001)", () => {
    const steps: any[] = wf["jobs"].publish.steps;
    const publishing = steps.filter((x) => String(x.run ?? "").includes("publish-package.ts"));
    expect(publishing).toHaveLength(1);
    // the environment's approval comes before the job's first step; nothing after the publish step waits for anyone
    expect(steps.slice(steps.indexOf(publishing[0]) + 1).every((x) => x.if === "always()")).toBe(true);
    expect(text).not.toMatch(/npm stage approve|approve the staged/);
  });
});
