// Point a checkout at an engine release from the registry, for the engine-release run (research R11): remove the override that links
// the vendored build, and set the catalog's `relate-wasm` to the version. Edits the working tree only; the result is never committed.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { isRelease } from "./lib/ranges.js";
import { ENGINE, repoRoot } from "./lib/workspace.js";

export function useEngine(root: string, version: string): void {
  if (!isRelease(version)) throw new Error(`"${version}" is not a release version of the engine`);
  const file = join(root, "pnpm-workspace.yaml");
  const doc = YAML.parseDocument(readFileSync(file, "utf8"));
  doc.setIn(["catalog", "@relate/relate-wasm"], version);
  // Packages that declare the engine only as a peer (the core, the adapters) would otherwise install the newest version their
  // range allows, a second copy of an older engine beside the one under test; the override leaves one engine in the workspace.
  doc.setIn(["overrides", ENGINE], version);
  // a release minutes old is younger than the package manager's minimum release age, so the supported version is excluded by name
  const entry = `${ENGINE}@${version}`;
  const excluded = (doc.getIn(["minimumReleaseAgeExclude"]) as YAML.YAMLSeq | undefined)?.toJSON() as string[] | undefined;
  if (!excluded?.includes(entry)) doc.addIn(["minimumReleaseAgeExclude"], entry);
  writeFileSync(file, String(doc));
}

function main(): void {
  const version = process.argv[2];
  if (!version) {
    console.error("use-engine: an engine version is required");
    process.exit(2);
  }
  try {
    useEngine(repoRoot(), version);
  } catch (err) {
    console.error(`use-engine: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  console.log(`use-engine: the workspace now takes the engine ${version} from the registry`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
