// The support matrix (FR-014, FR-015): one row per published package, read from its manifest and the lockfile. Nothing in a row is
// written by hand; a changed peer range changes the row on the next generation.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvedVersion } from "./lockfile.js";
import { slugOf } from "./lib/site.js";
import { ENGINE, CORE, loadPackages, releaseOrder, repoRoot } from "../release/lib/workspace.js";

/** Where a package's tested-against framework version comes from: the framework's name and the lockfile importer that resolves it. */
export const FRAMEWORKS: Record<string, { framework: string; importer: string } | null> = {
  "@relate/contrib-web": null,
  "@relate/contrib-astro": { framework: "astro", importer: "packages/astro" },
  "@relate/contrib-nextjs": { framework: "next", importer: "packages/nextjs/conformance-site" },
  "@relate/contrib-observable": { framework: "@observablehq/framework", importer: "packages/observable/conformance-site" },
  "@relate/contrib-sveltekit": { framework: "@sveltejs/kit", importer: "packages/sveltekit/conformance-site" },
  "@relate/contrib-react-admin": { framework: "react-admin", importer: "demos/react-admin" },
  "@relate/contrib-phaser": { framework: "phaser", importer: "packages/phaser" },
};

export interface MatrixRow {
  package: string;
  slug: string;
  version: string;
  /** The engine range the package declares, or null when it reaches the engine through the core. */
  engineRange: string | null;
  /** The core range, for a package that peers on it. */
  coreRange: string | null;
  framework: string | null;
  frameworkRange: string | null;
  testedAgainst: string | null;
  /** What a version outside the range means. */
  outOfRange: string;
}

export class MatrixError extends Error {}

const OUTSIDE = "A version outside a range is not covered by the release checks: installing it may warn about a peer mismatch, and nothing here promises it works.";
const OUTSIDE_VIA_CORE = "The engine is reached through the core, so the engine range is the core's row. A framework version outside its range is not covered by the release checks.";

export function buildMatrix(root: string = repoRoot()): MatrixRow[] {
  const lock = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
  const rows: MatrixRow[] = [];
  for (const pkg of releaseOrder(loadPackages(root))) {
    const peers = pkg.manifest.peerDependencies ?? {};
    const source = FRAMEWORKS[pkg.name];
    if (source === undefined) throw new MatrixError(`${pkg.name}: no framework source is named for it in the matrix`);
    let tested: string | null = null;
    let frameworkRange: string | null = null;
    if (source) {
      frameworkRange = peers[source.framework] ?? null;
      if (!frameworkRange) throw new MatrixError(`${pkg.name}: the manifest has no peer range for ${source.framework}`);
      const v = resolvedVersion(lock, source.importer, source.framework);
      if (!v) throw new MatrixError(`${pkg.name}: the lockfile resolves no ${source.framework} for ${source.importer}`);
      tested = v;
    }
    const engineRange = peers[ENGINE] ?? null;
    rows.push({
      package: pkg.name,
      slug: slugOf(pkg.name),
      version: pkg.manifest.version,
      engineRange,
      coreRange: pkg.name === CORE ? null : peers[CORE] ?? null,
      framework: source ? source.framework : null,
      frameworkRange,
      testedAgainst: tested,
      outOfRange: engineRange ? OUTSIDE : OUTSIDE_VIA_CORE,
    });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(buildMatrix(), null, 2));
