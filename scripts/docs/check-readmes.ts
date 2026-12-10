// The release check for the generated READMEs (FR-018): each package's committed README must equal what the generator produces.
// The README ships in the package, so this is the one documentation check that can stop a release (ADR-014 2.4).
//
// usage: tsx scripts/docs/check-readmes.ts [--package <name>]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateReadmes, ReadmeError } from "./readme.js";
import { MatrixError } from "./matrix.js";
import { repoRoot } from "../release/lib/workspace.js";

export interface Finding {
  package: string;
  detail: string;
}

/** The first line at which two texts differ, 1-based, with both lines. */
export function firstDifference(committed: string, generated: string): string {
  const a = committed.split("\n");
  const b = generated.split("\n");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return `line ${i + 1}: committed ${JSON.stringify(a[i] ?? "(end of file)")}, generated ${JSON.stringify(b[i] ?? "(end of file)")}`;
  }
  return "no difference";
}

export function checkReadmes(root: string, only: string[] = []): Finding[] {
  const findings: Finding[] = [];
  let generated;
  try {
    generated = generateReadmes(root);
  } catch (e) {
    if (e instanceof ReadmeError || e instanceof MatrixError) {
      const name = /^(@relate\/[a-z-]+)/.exec(e.message)?.[1] ?? "(repository)";
      return [{ package: name, detail: e.message }];
    }
    throw e;
  }
  for (const { pkg, text } of generated.values()) {
    if (only.length && !only.includes(pkg.name)) continue;
    const file = join(pkg.dir, "README.md");
    if (!existsSync(file)) {
      findings.push({ package: pkg.name, detail: `${pkg.folder}/README.md is missing; run pnpm docs:generate` });
      continue;
    }
    const committed = readFileSync(file, "utf8");
    if (committed !== text) findings.push({ package: pkg.name, detail: `${pkg.folder}/README.md differs from the generated page at ${firstDifference(committed, text)}; run pnpm docs:generate` });
  }
  return findings;
}

function main(): void {
  const args = process.argv.slice(2);
  const only = args.flatMap((a, i) => (a === "--package" && args[i + 1] ? [args[i + 1]!] : []));
  const findings = checkReadmes(repoRoot(), only);
  for (const f of findings) console.error(`check-readmes: ${f.package}: ${f.detail}`);
  if (findings.length) process.exit(1);
  console.log("check-readmes: passed");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
