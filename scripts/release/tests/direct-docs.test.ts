// covers-dp: FR-007, SC-004
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoRoot } from "../lib/workspace.js";

const doc = readFileSync(join(repoRoot(), "docs/releasing.md"), "utf8");

describe("docs/releasing.md describes the direct publish", () => {
  it("names the reviewer's approval, the environment and where it is set", () => {
    for (const s of ["reviewer's approval", "npm-publish", "Required reviewers", "Review deployments"]) expect(doc).toContain(s);
  });
  it("names the registry setting that allows direct publishing", () => {
    expect(doc).toContain("direct publishing allowed");
  });
  it("says what staging is kept for, and that the workflow does not call it", () => {
    expect(doc).toContain("Staged publishing, kept for a later lane");
    expect(doc).toContain("does not call them");
  });
  it("no longer says the tag stages the package", () => {
    expect(doc).not.toMatch(/\*\*stages\*\* the tarball/);
    expect(doc).not.toContain("approves the staged version");
  });
});
