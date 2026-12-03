// Run every package's checks against an engine release and write the results (FR-019; data-model.md `Engine run result`). For each
// package: its unit tests (which include its engine-assumptions canary file) and its conformance check if it has one; then the drift
// check once, for the workspace. A package passes when every command exits 0; its failures are the titles of the failed tests read
// from the package's Vitest report.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checksFor, phaseOf } from "./checks-for.js";
import type { RunResult } from "./engine-run-report.js";
import { loadPackages, releaseOrder, repoRoot, type Pkg } from "./lib/workspace.js";

type VitestReport = { testResults?: { assertionResults?: { status: string; fullName?: string; title?: string }[] }[] };

/** The titles of the tests that failed, from a Vitest JSON report. */
export function failedTitles(report: VitestReport): string[] {
  return (report.testResults ?? []).flatMap((f) => (f.assertionResults ?? []).filter((a) => a.status === "failed").map((a) => a.fullName ?? a.title ?? "(a test with no title)"));
}

export type Runner = (command: string[], cwd: string) => { status: number };

const defaultRunner: Runner = (command, cwd) => ({ status: spawnSync(command[0]!, command.slice(1), { cwd, stdio: "inherit" }).status ?? 1 });

/** The scripts that run a package's tests against the engine: its unit command and its conformance command, if it has them. */
export function engineScripts(root: string, pkg: Pkg): string[] {
  const unit = checksFor(root, pkg.name).filter((s) => !s.endsWith("-package") && phaseOf(s) !== "trace");
  const folder = pkg.folder.replace("packages/", "");
  const scripts = (pkg.manifest["scripts"] as Record<string, string> | undefined) ?? {};
  const conformance = [`test:${folder}-conformance`, "test:conformance"].find((s) => scripts[s] !== undefined);
  return conformance ? [...unit, conformance] : unit;
}

/** The command for one check: a `root:<script>` entry is a script of the workspace root, the rest are the package's own. */
export function checkCommand(pkgName: string, script: string, extra: string[] = []): string[] {
  return script.startsWith("root:") ? ["pnpm", "run", script.slice("root:".length), ...extra] : ["pnpm", "--filter", pkgName, "run", script, ...extra];
}

export const DRIFT = "(drift check)";
export const BROWSERS = ["chromium", "firefox", "webkit"];

/** One part of an engine run, run as its own job: a package's unit checks, one browser's checks for a package, or the drift check. */
export interface Leg {
  id: string;
  package: string;
  /** "" for the unit checks and the drift check. */
  browser: string;
}

const isBrowserScript = (script: string): boolean => phaseOf(script) === "browsers";

/** The legs of an engine run, in release order: each package's unit leg and one leg per browser, then the drift check. */
export function engineLegs(root: string): Leg[] {
  const legs: Leg[] = [];
  for (const pkg of releaseOrder(loadPackages(root))) {
    const folder = pkg.folder.replace("packages/", "");
    const scripts = engineScripts(root, pkg);
    if (scripts.some((s) => !isBrowserScript(s))) legs.push({ id: `${folder}-units`, package: pkg.name, browser: "" });
    if (scripts.some(isBrowserScript)) for (const browser of BROWSERS) legs.push({ id: `${folder}-${browser}`, package: pkg.name, browser });
  }
  legs.push({ id: "drift", package: DRIFT, browser: "" });
  return legs;
}

/** Run one leg and say what passed. A browser leg names the failed scripts; a unit leg names the failed tests from the Vitest report. */
export function runLeg(root: string, version: string, leg: Leg, run: Runner = defaultRunner): RunResult {
  if (leg.package === DRIFT) {
    const ok = run(["pnpm", "run", "test:drift"], root).status === 0;
    return { version, results: [{ package: DRIFT, passed: ok, failures: ok ? [] : ["the drift check failed against this engine release"] }] };
  }
  const pkg = loadPackages(root).find((p) => p.name === leg.package);
  if (!pkg) throw new Error(`engine-run: no package named ${leg.package}`);
  const scripts = engineScripts(root, pkg).filter((s) => (leg.browser ? isBrowserScript(s) : !isBrowserScript(s)));
  const failedScripts = scripts.filter((s) => run(checkCommand(pkg.name, s, leg.browser ? [`--project=${leg.browser}`] : []), root).status !== 0);
  const reportFile = join(pkg.dir, "reports/vitest.json");
  const failures =
    failedScripts.length === 0 ? [] : leg.browser ? failedScripts.map((s) => `${s} (${leg.browser})`) : existsSync(reportFile) ? failedTitles(JSON.parse(readFileSync(reportFile, "utf8")) as VitestReport) : [];
  return { version, results: [{ package: pkg.name, passed: failedScripts.length === 0, failures: failedScripts.length > 0 && failures.length === 0 ? failedScripts.map((s) => `${s} failed`) : failures }] };
}

/** The legs' results as one run result, in release order. A leg with no result makes the run incomplete: it is listed, and nothing is judged. */
export function mergeLegResults(version: string, legs: Leg[], parts: Record<string, RunResult | undefined>, order: string[]): { missing: string[]; result: RunResult } {
  const missing = legs.filter((l) => !parts[l.id]).map((l) => l.id);
  const results: RunResult["results"] = [];
  for (const name of [...order, DRIFT]) {
    const mine = legs.filter((l) => l.package === name).map((l) => parts[l.id]).filter((p): p is RunResult => p !== undefined).flatMap((p) => p.results);
    if (mine.length === 0) continue;
    results.push({ package: name, passed: mine.every((r) => r.passed), failures: [...new Set(mine.flatMap((r) => r.failures))] });
  }
  return { missing, result: { version, results } };
}

export function runEngineChecks(root: string, version: string, run: Runner = defaultRunner): RunResult {
  const results: RunResult["results"] = [];
  for (const pkg of releaseOrder(loadPackages(root))) {
    let passed = true;
    for (const script of engineScripts(root, pkg)) {
      if (run(checkCommand(pkg.name, script), root).status !== 0) passed = false;
    }
    const reportFile = join(pkg.dir, "reports/vitest.json");
    const failures = !passed && existsSync(reportFile) ? failedTitles(JSON.parse(readFileSync(reportFile, "utf8")) as VitestReport) : [];
    results.push({ package: pkg.name, passed, failures });
  }
  const drift = run(["pnpm", "run", "test:drift"], root).status === 0;
  results.push({ package: "(drift check)", passed: drift, failures: drift ? [] : ["the drift check failed against this engine release"] });
  return { version, results };
}

function main(): void {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  if (args.includes("--list-legs")) {
    console.log(JSON.stringify(engineLegs(repoRoot()))); // the job matrix of the workflow
    return;
  }
  const version = args[0];
  const out = flag("--out") ?? "engine-results.json";
  if (!version) {
    console.error("engine-run: an engine version is required");
    process.exit(2);
  }
  const legId = flag("--leg");
  if (legId) {
    const leg = engineLegs(repoRoot()).find((l) => l.id === legId);
    if (!leg) {
      console.error(`engine-run: no leg named ${legId}`);
      process.exit(2);
    }
    const part = runLeg(repoRoot(), version, leg);
    writeFileSync(out, JSON.stringify({ leg, ...part }, null, 2));
    const failed = part.results.filter((r) => !r.passed);
    console.log(`engine-run: leg ${leg.id} ${failed.length === 0 ? "passed" : "failed"} against ${version}`);
    process.exit(0); // the leg's file says what passed; the collect job decides what to do next
  }
  const result = runEngineChecks(repoRoot(), version);
  writeFileSync(out, JSON.stringify(result, null, 2));
  const failed = result.results.filter((r) => !r.passed);
  console.log(`engine-run: ${result.results.length - failed.length} of ${result.results.length} passed against ${version}`);
  process.exit(0); // the results file says what passed; the workflow decides what to do next
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
