// covers-sr: FR-009
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { verifyPublished, type Install } from "../lib/verify-published.js";

const statement = (repo: string) => Buffer.from(JSON.stringify({ predicate: { buildDefinition: { externalParameters: { workflow: { repository: `https://github.com/${repo}` } } } } })).toString("base64");
const attestations = (repo: string) => ({ attestations: [{ predicateType: "https://slsa.dev/provenance/v1", bundle: { dsseEnvelope: { payload: statement(repo) } } }] });

function registry(over: { peers?: Record<string, string>; attest?: unknown; noAttest?: boolean } = {}): typeof fetch {
  const doc = { name: "@relate/contrib-x", version: "1.0.0", main: "./dist/index.js", peerDependencies: over.peers ?? { "@relate/relate-wasm": ">=1.4.0 <=1.4.0" }, dist: over.noAttest ? {} : { attestations: { url: "https://registry.test/att" } } };
  return (async (url: string) => (String(url).endsWith("/att") ? new Response(JSON.stringify(over.attest ?? attestations("relatedb/relate-contrib"))) : new Response(JSON.stringify(doc)))) as typeof fetch;
}
const installWith = (files: string[]): Install => () => {
  const dir = mkdtempSync(join(tmpdir(), "vp-"));
  const pkg = join(dir, "node_modules", "@relate", "contrib-x", "dist");
  mkdirSync(pkg, { recursive: true });
  for (const f of files) writeFileSync(join(pkg, f), "");
  return { dir };
};
const manifest = { peerDependencies: { "@relate/relate-wasm": ">=1.4.0 <=1.4.0" } };
const run = (fetchImpl: typeof fetch, install: Install, m: Record<string, unknown> = manifest) => verifyPublished({ name: "@relate/contrib-x", version: "1.0.0", repo: "relatedb/relate-contrib", manifestAtTag: m, registry: "https://registry.test", fetchImpl, install });

describe("verifying a public version", () => {
  it("passes when provenance, ranges and a clean install all match", async () => {
    expect(await run(registry(), installWith(["index.js"]))).toEqual([]);
  });
  it("finds a missing attestation", async () => {
    expect((await run(registry({ noAttest: true }), installWith(["index.js"]))).map((f) => f.check)).toEqual(["provenance-missing"]);
  });
  it("finds a provenance that names another repository", async () => {
    expect((await run(registry({ attest: attestations("someone/else") }), installWith(["index.js"]))).map((f) => f.check)).toEqual(["provenance-repository"]);
  });
  it("finds a peer or engine range that differs from the manifest at the tag", async () => {
    expect((await run(registry({ peers: { "@relate/relate-wasm": ">=1.3.0 <=1.4.0" } }), installWith(["index.js"]))).map((f) => f.check)).toEqual(["peer-ranges"]);
  });
  it("finds a failed install and a missing entry point", async () => {
    expect((await run(registry(), () => ({ error: "ETARGET" }))).map((f) => f.check)).toEqual(["install"]);
    expect((await run(registry(), installWith([]))).map((f) => f.check)).toEqual(["entry-missing"]);
  });
  it("finds a registry that does not answer", async () => {
    expect((await run((async () => new Response("no", { status: 503 })) as typeof fetch, installWith([]))).map((f) => f.check)).toEqual(["registry"]);
  });
});
