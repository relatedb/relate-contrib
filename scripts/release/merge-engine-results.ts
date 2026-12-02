// Join the legs of an engine run into one result (ADR-013 2.3). Each leg is a job of the engine-release workflow that wrote
// `leg-result.json` into an artifact folder under `--dir`. When a leg has no result (it was cancelled, timed out or never started) the
// run is incomplete: the legs are listed, no result is written, and the release stays untested.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { engineLegs, mergeLegResults, type Leg } from "./engine-run.js";
import type { RunResult } from "./engine-run-report.js";
import { loadPackages, releaseOrder, repoRoot } from "./lib/workspace.js";

export type LegFile = RunResult & { leg: Leg };

/** The leg results found under a folder: one `leg-result.json` in each of its subfolders. */
export function readLegFiles(dir: string): Record<string, LegFile> {
  const parts: Record<string, LegFile> = {};
  if (!existsSync(dir)) return parts;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name, "leg-result.json");
    if (entry.isDirectory() && existsSync(file)) {
      const part = JSON.parse(readFileSync(file, "utf8")) as LegFile;
      parts[part.leg.id] = part;
    }
  }
  return parts;
}

function main(): void {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const version = args[0];
  const dir = flag("--dir");
  const out = flag("--out") ?? "engine-results.json";
  if (!version || !dir) {
    console.error("merge-engine-results: <version> --dir <folder> are required");
    process.exit(2);
  }
  const root = repoRoot();
  const { missing, result } = mergeLegResults(version, engineLegs(root), readLegFiles(dir), releaseOrder(loadPackages(root)).map((p) => p.name));
  if (missing.length > 0) {
    console.error(`merge-engine-results: the run is incomplete; no result from: ${missing.join(", ")}`);
    process.exit(1);
  }
  writeFileSync(out, JSON.stringify(result, null, 2));
  const failed = result.results.filter((r) => !r.passed);
  console.log(`merge-engine-results: ${result.results.length - failed.length} of ${result.results.length} passed against ${version}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
