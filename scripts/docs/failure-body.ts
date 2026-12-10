// Prints the text for a tracking issue about the sections that failed to assemble (docs-site/.sections/report.json), or nothing when
// every section assembled. Used by the docs workflow (ADR-014 2.5).
//
// usage: tsx scripts/docs/failure-body.ts [--report docs-site/.sections/report.json]
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { repoRoot } from "../release/lib/workspace.js";

export interface Failure { package: string; tag: string; reason: string }

/** The issue text for a list of failed sections; the empty string when there are none. */
export function failureBody(failures: Failure[]): string {
  if (failures.length === 0) return "";
  const lines = failures.map((f) => `- \`${f.package}\` at \`${f.tag}\`: ${f.reason.replace(/\s+/g, " ").trim()}`);
  return `These documentation sections failed to assemble; the last good section of each stays in the published site.\n\n${lines.join("\n")}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const path = args.includes("--report") ? args[args.indexOf("--report") + 1]! : `${repoRoot()}/docs-site/.sections/report.json`;
  if (existsSync(path)) {
    const report = JSON.parse(readFileSync(path, "utf8")) as { failures?: Failure[] };
    const body = failureBody(report.failures ?? []);
    if (body) console.log(body);
  }
}
