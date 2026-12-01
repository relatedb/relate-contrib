// Wait until every `@relate` peer of a package is public at a version its range accepts (ADR-013 amendment 2026-11-30, 2.6).
// The engine is upstream and is the gate's concern, not waited for. A registry that gives no answer counts as "not yet"; it is never
// taken for the peer being present.
import { fileURLToPath } from "node:url";
import semver from "semver";
import { DEFAULT_REGISTRY, fetchVersions } from "./lib/registry.js";
import { findPackage, loadPackages, repoRoot } from "./lib/workspace.js";

const ENGINE = "@relate/relate-wasm";

export interface WaitOptions {
  peers: Record<string, string>;
  registry?: string;
  intervalMs: number;
  limitMs: number;
  fetchImpl?: typeof fetch;
  /** Injected so that a test does not sleep. */
  sleep?: (ms: number) => Promise<void>;
}

export type WaitResult = { ok: true; waitedMs: number } | { ok: false; message: string };

export async function waitForPeers(opts: WaitOptions): Promise<WaitResult> {
  const { registry = DEFAULT_REGISTRY, intervalMs, limitMs, fetchImpl, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  const peers = Object.entries(opts.peers).filter(([n]) => n.startsWith("@relate/") && n !== ENGINE);
  const notes = new Map<string, string>();
  for (let waited = 0; ; waited += intervalMs) {
    let missing = 0;
    for (const [name, range] of peers) {
      const known = await fetchVersions(name, registry, fetchImpl);
      if (known.status === "ok" && known.versions.some((v) => semver.satisfies(v, range))) {
        notes.delete(name);
        continue;
      }
      missing++;
      notes.set(name, known.status === "unreachable" ? `the registry gave no answer (${known.detail})` : known.status === "absent" ? "not on the registry" : `public versions ${known.versions.join(", ") || "none"} do not satisfy it`);
    }
    if (missing === 0) return { ok: true, waitedMs: waited };
    if (waited + intervalMs > limitMs) {
      const lines = [...notes].map(([n, why]) => `${n} (needs ${opts.peers[n]}): ${why}`);
      return { ok: false, message: `gave up after ${Math.round(waited / 60000)} minutes; a peer is not public: ${lines.join("; ")}. Approve its staged release, then re-run this release.` };
    }
    await sleep(intervalMs);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const name = flag("--package");
  if (!name) {
    console.error("wait-peers: --package is required");
    process.exit(2);
  }
  const pkg = findPackage(loadPackages(repoRoot()), name);
  if (!pkg) {
    console.error(`wait-peers: ${name} is not a package of this workspace`);
    process.exit(2);
  }
  const r = await waitForPeers({
    peers: (pkg.manifest.peerDependencies ?? {}) as Record<string, string>,
    registry: flag("--registry"),
    intervalMs: Number(flag("--interval") ?? 60) * 1000,
    limitMs: Number(flag("--limit") ?? 180) * 60 * 1000,
  });
  if (!r.ok) {
    console.error(`wait-peers: ${name}: ${r.message}`);
    process.exit(1);
  }
  console.log(`wait-peers: ${name}: every @relate peer is public${r.waitedMs ? ` (waited ${Math.round(r.waitedMs / 1000)} s)` : ""}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
