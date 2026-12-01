// covers-sr: FR-001, FR-002, FR-003
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stagePublish } from "../stage-publish.js";

function setup(exit: number) {
  const dir = mkdtempSync(join(tmpdir(), "stage-test-"));
  mkdirSync(join(dir, "package"));
  writeFileSync(join(dir, "package", "package.json"), '{"name":"@relate/contrib-x","version":"1.2.3"}');
  const tarball = join(dir, "x.tgz");
  execFileSync("tar", ["-czf", tarball, "-C", dir, "package"]);
  const log = join(dir, "npm.log");
  const stub = join(dir, "npm-stub.mjs");
  writeFileSync(stub, `import {appendFileSync,readFileSync} from "node:fs"; appendFileSync(${JSON.stringify(log)}, JSON.stringify({args:process.argv.slice(2),cwd:process.cwd(),pkg:JSON.parse(readFileSync("package.json","utf8")).version})+"\\n"); console.log("stage-id st_123"); process.exit(${exit});`);
  return { tarball, log, summary: join(dir, "summary.md"), npm: [process.execPath, stub] };
}

describe("staging a packed tarball", () => {
  it("stages from the extracted tarball with provenance and never publishes live", () => {
    const s = setup(0);
    expect(stagePublish({ tarball: s.tarball, name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary })).toBe(0);
    const call = JSON.parse(readFileSync(s.log, "utf8").trim());
    expect(call.args).toEqual(["stage", "publish", "--access", "public", "--provenance"]);
    expect(call.pkg).toBe("1.2.3");
    expect(call.cwd).toMatch(/package$/);
    expect(call.args).not.toContain("--tag");
  });

  it("records the tool's output and the registry page in the summary", () => {
    const s = setup(0);
    stagePublish({ tarball: s.tarball, name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary });
    const text = readFileSync(s.summary, "utf8");
    expect(text).toContain("stage-id st_123");
    expect(text).toContain("https://www.npmjs.com/package/@relate/contrib-x");
    expect(text).toContain("not public until a maintainer approves");
  });

  it("fails when the command fails, and says nothing was published", () => {
    const s = setup(3);
    expect(stagePublish({ tarball: s.tarball, name: "@relate/contrib-x", version: "1.2.3", npm: s.npm, summaryFile: s.summary })).toBe(3);
    expect(readFileSync(s.summary, "utf8")).toContain("Nothing was published");
  });
});
