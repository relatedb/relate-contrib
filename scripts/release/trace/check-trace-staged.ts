// Traceability check for specs/014-staged-release-automation (FR-016): every requirement (FR-n) and success criterion (SC-n) must be
// named in a `// covers-sr: FR-n, SC-n` tag in a test file of the release scripts, and those tests must pass.
//
// usage: tsx scripts/release/trace/check-trace-staged.ts [--static]
//   default   also read scripts/release/reports/vitest.json and require the tagged files to pass
//   --static  only check that every id is tagged
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const release = resolve(here, "..");
const repo = resolve(release, "../..");
const staticOnly = process.argv.includes("--static");

const spec = readFileSync(process.env["TRACE_SPEC"] ?? join(repo, "specs/014-staged-release-automation/spec.md"), "utf8");
const required = new Set<string>();
for (const m of spec.matchAll(/\*\*((?:FR|SC)-\d+)\*\*/g)) required.add(m[1]!);

const testsDir = join(release, "tests");
const tagged = new Map<string, string[]>(); // id -> files
for (const f of readdirSync(testsDir).filter((n) => n.endsWith(".test.ts"))) {
  const first = readFileSync(join(testsDir, f), "utf8").split("\n").slice(0, 3).join("\n");
  const m = /covers-sr:\s*([^\n]*)/.exec(first);
  if (!m) continue;
  for (const id of m[1]!.split(/[,\s]+/).filter((x) => /^(FR|SC)-\d+$/.test(x))) tagged.set(id, [...(tagged.get(id) ?? []), f]);
}

const problems: string[] = [];
for (const id of [...required].sort()) if (!tagged.has(id)) problems.push(`${id} has no test tagged covers-sr`);

if (!staticOnly) {
  const report = join(release, "reports/vitest.json");
  if (!existsSync(report)) problems.push("scripts/release/reports/vitest.json is missing: run `pnpm test:release` first");
  else {
    const results = (JSON.parse(readFileSync(report, "utf8")) as { testResults: Array<{ name: string; status: string }> }).testResults;
    const failed = new Set(results.filter((r) => r.status !== "passed").map((r) => r.name.split("/").pop()!));
    const ran = new Set(results.map((r) => r.name.split("/").pop()!));
    for (const [id, files] of tagged) {
      if (!required.has(id)) continue;
      for (const f of files) {
        if (!ran.has(f)) problems.push(`${id}: ${f} did not run`);
        else if (failed.has(f)) problems.push(`${id}: ${f} did not pass`);
      }
    }
  }
}

if (problems.length) {
  console.error(`trace (specs/014): ${problems.length} problem(s)\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`trace (specs/014): all ${required.size} requirements and success criteria are tagged${staticOnly ? "" : " and their tests passed"}`);
