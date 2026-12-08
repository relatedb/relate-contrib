// Traceability check for specification 016: every requirement (FR-nnn) and success criterion (SC-nnn) must be
// named in a `// covers-bnd: …` tag in a test under tests/bounds, and those tests must pass.
// Tags use `covers-bnd:` so that the ids do not collide with those of the other specifications.
//
// usage: tsx tests/bounds/trace/check-trace-bounds.ts [--static]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const pkg = resolve(here, "../../..");
const repo = resolve(pkg, "../..");
const staticOnly = process.argv.includes("--static");

const spec = readFileSync(join(repo, "specs/016-call-bounds/spec.md"), "utf8");
const required = new Set<string>();
for (const m of spec.matchAll(/\*\*((?:FR|SC)-\d+)\*\*/g)) required.add(m[1]!);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const testRoot = join(pkg, "tests/bounds");
const testFiles = walk(testRoot).filter((f) => /\.(test|spec)\.ts$/.test(f));
const tagged = new Map<string, string[]>();
for (const file of testFiles) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/\/\/\s*covers-bnd:\s*([^\n]+)/g)) {
    for (const raw of m[1]!.split(/[,\s]+/)) {
      const id = raw.trim();
      if (/^(FR|SC)-\d+$/.test(id)) tagged.set(id, [...(tagged.get(id) ?? []), relative(pkg, file)]);
    }
  }
}

const passing = new Map<string, boolean>();
const note = (file: string, ok: boolean): void => {
  const key = file.replace(/^.*?(tests\/bounds\/)/, "tests/bounds/");
  passing.set(key, (passing.get(key) ?? true) && ok);
};
let haveReports = false;
const vitest = join(pkg, "reports/bounds-vitest.json");
if (existsSync(vitest)) {
  haveReports = true;
  const r = JSON.parse(readFileSync(vitest, "utf8")) as { testResults?: Array<{ name: string; status: string }> };
  for (const f of r.testResults ?? []) note(f.name, f.status === "passed");
}
const playwright = join(pkg, "reports/bounds-playwright.json");
if (existsSync(playwright)) {
  haveReports = true;
  type Spec = { file: string; ok: boolean };
  type Suite = { specs?: Spec[]; suites?: Suite[] };
  const visit = (s: Suite): void => {
    for (const sp of s.specs ?? []) note(join("tests/bounds/browser", sp.file), sp.ok);
    for (const c of s.suites ?? []) visit(c);
  };
  visit(JSON.parse(readFileSync(playwright, "utf8")) as Suite);
}

const untagged = [...required].filter((id) => !tagged.has(id));
const notPassing: string[] = [];
if (!staticOnly) {
  if (!haveReports) {
    console.error("trace: no reports found in reports/. Run the tests first, or use --static.");
    process.exit(1);
  }
  for (const [id, files] of tagged) {
    if (!required.has(id)) continue;
    // a file of @perf tests is run by the performance workflow, which no release or merge waits for: it must be tagged, not passing here
    const perf = (f: string): boolean => /@perf/.test(readFileSync(join(pkg, f), "utf8"));
    const gated = files.filter((f) => !perf(f));
    if (!gated.every((f) => passing.get(f) !== false) || (gated.length === files.length && !files.some((f) => passing.get(f) === true))) notPassing.push(id);
  }
}

const unknown = [...tagged.keys()].filter((id) => !required.has(id));
console.log(`trace: ${required.size} ids in the specification, ${tagged.size} tagged in ${testFiles.length} test files`);
if (unknown.length) console.error(`trace: tags that match no id in the specification: ${unknown.join(", ")}`);
if (untagged.length) console.error(`trace: ids with no tagged test: ${untagged.join(", ")}`);
if (notPassing.length) console.error(`trace: ids whose tagged tests have not passed: ${notPassing.join(", ")}`);
process.exit(untagged.length || notPassing.length || unknown.length ? 1 : 0);
