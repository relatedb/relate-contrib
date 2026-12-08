// covers-sr: FR-014, FR-015, SC-006
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../lib/workspace.js";

const doc = readFileSync(join(repoRoot(), "docs/releasing.md"), "utf8");

describe("docs/releasing.md describes the staged publishing that is kept", () => {
  it("names staging, the approver and both ways to approve", () => {
    expect(doc).toMatch(/\*\*staged\*\*/);
    expect(doc).toContain("npm stage approve");
    expect(doc).toContain("Staged Packages");
    expect(doc).toContain("two-factor authentication");
    expect(doc).toContain("**Who approves**");
  });
  it("names the wait, its limit and its variable", () => {
    expect(doc).toContain("waits");
    expect(doc).toContain("180 minutes");
    expect(doc).toContain("PEER_WAIT_MINUTES");
  });
  it("describes the after-release workflow, its issues and its labels", () => {
    for (const s of ["after-release", "release-blog", "release-verification", "release-awaiting-approval", "Releases awaiting approval", "seven days"]) expect(doc).toContain(s);
  });
  it("names the registry setting that lets the trusted publisher stage", () => {
    expect(doc).toContain("--allow-stage-publish");
  });
  it("records the open items", () => {
    expect(doc).toContain("Open items");
    expect(doc).toContain("stage identifier");
    expect(doc).toContain("expires");
  });
  it("no longer says that the tag publishes the package live", () => {
    expect(doc).not.toMatch(/publishes the tarball/);
  });
});
