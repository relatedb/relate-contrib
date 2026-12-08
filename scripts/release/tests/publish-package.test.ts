// covers-dp: FR-001, FR-002, FR-005, FR-006
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publishPackage } from "../publish-package.js";

function setup(exit: number, message = "published") {
  const dir = mkdtempSync(join(tmpdir(), "publish-test-"));
  const log = join(dir, "npm.log");
  const stub = join(dir, "npm-stub.mjs");
  writeFileSync(stub, `import {appendFileSync} from "node:fs"; appendFileSync(${JSON.stringify(log)}, JSON.stringify({args:process.argv.slice(2),token:process.env.NODE_AUTH_TOKEN??null})+"\\n"); console.error(${JSON.stringify(message)}); process.exit(${exit});`);
  return { log, summary: join(dir, "summary.md"), npm: [process.execPath, stub] };
}

describe("publishing a packed tarball", () => {
  it("publishes the tarball with provenance and public access, with no stage, tag or token", () => {
    const s = setup(0);
    expect(publishPackage({ tarball: "/x/a.tgz", name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary })).toBe(0);
    const call = JSON.parse(readFileSync(s.log, "utf8").trim());
    expect(call.args).toEqual(["publish", "/x/a.tgz", "--access", "public", "--provenance"]);
    expect(call.args).not.toContain("stage");
    expect(call.args).not.toContain("--tag");
    expect(call.token).toBeNull();
  });

  it("records the package, version, commit and that the version is public", () => {
    const s = setup(0);
    publishPackage({ tarball: "t.tgz", name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary, sha: "abc1234" });
    const text = readFileSync(s.summary, "utf8");
    expect(text).toContain("Published @relate/contrib-x@1.2.3 from abc1234");
    expect(text).toContain("The version is public");
  });

  it("fails when the registry tool fails, says nothing was published, and does not retry", () => {
    const s = setup(1, "You cannot publish over the previously published versions: 1.2.3");
    expect(publishPackage({ tarball: "t.tgz", name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary })).toBe(1);
    expect(readFileSync(s.summary, "utf8")).toContain("Nothing was published");
    expect(readFileSync(s.summary, "utf8")).toContain("previously published versions");
    expect(readFileSync(s.log, "utf8").trim().split("\n")).toHaveLength(1);
  });
});
