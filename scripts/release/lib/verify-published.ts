// The checks on a version that has become public (ADR-013 amendment 2026-11-30; research R7): its provenance names this repository,
// its peer ranges (which carry the engine range) equal the manifest's at the tag, and a clean install holds every entry point.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_REGISTRY } from "./registry.js";
import { entryTargets } from "../check-tarball.js";

export interface Finding {
  check: "registry" | "provenance-missing" | "provenance-repository" | "peer-ranges" | "install" | "entry-missing" | "changelog";
  detail: string;
}

/** Installs the package in a clean folder and returns the folder, or an error text. */
export type Install = (spec: string) => { dir: string } | { error: string };

export const npmInstall: Install = (spec) => {
  const dir = mkdtempSync(join(tmpdir(), "verify-published-"));
  try {
    writeFileSync(join(dir, "package.json"), '{"name":"verify","version":"0.0.0","private":true}');
    execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", spec], { cwd: dir, stdio: "pipe", encoding: "utf8" });
    return { dir };
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    return { error: err instanceof Error ? err.message.split("\n")[0]! : String(err) };
  }
};

export interface VerifyInput {
  name: string;
  version: string;
  /** `owner/name` of the repository the provenance must name. */
  repo: string;
  manifestAtTag: Record<string, unknown>;
  registry?: string;
  fetchImpl?: typeof fetch;
  install?: Install;
}

const sorted = (v: Record<string, string>): string => JSON.stringify(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)));

export async function verifyPublished(input: VerifyInput): Promise<Finding[]> {
  const { name, version, repo, manifestAtTag, registry = DEFAULT_REGISTRY, fetchImpl = fetch, install = npmInstall } = input;
  const findings: Finding[] = [];
  let doc: any;
  try {
    const res = await fetchImpl(`${registry.replace(/\/$/, "")}/${name.replace(/\//g, "%2F")}/${version}`);
    if (!res.ok) return [{ check: "registry", detail: `the registry answered ${res.status} for ${name}@${version}` }];
    doc = await res.json();
  } catch (err) {
    return [{ check: "registry", detail: `the registry's version document could not be read: ${err instanceof Error ? err.message : String(err)}` }];
  }

  // provenance
  const url: string | undefined = doc?.dist?.attestations?.url;
  if (!url) findings.push({ check: "provenance-missing", detail: "the published version carries no attestation" });
  else {
    try {
      const att = (await (await fetchImpl(url)).json()) as { attestations?: Array<{ predicateType?: string; bundle?: { dsseEnvelope?: { payload?: string } } }> };
      const prov = att.attestations?.find((a) => a.predicateType?.includes("slsa.dev/provenance"));
      if (!prov?.bundle?.dsseEnvelope?.payload) findings.push({ check: "provenance-missing", detail: "no provenance statement among the attestations" });
      else {
        const statement = Buffer.from(prov.bundle.dsseEnvelope.payload, "base64").toString("utf8");
        if (!statement.includes(`github.com/${repo}`)) findings.push({ check: "provenance-repository", detail: `the provenance does not name github.com/${repo}` });
      }
    } catch (err) {
      findings.push({ check: "provenance-missing", detail: `the attestation could not be read: ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  // ranges
  const want = (manifestAtTag["peerDependencies"] ?? {}) as Record<string, string>;
  const have = (doc?.peerDependencies ?? {}) as Record<string, string>;
  if (sorted(want) !== sorted(have)) findings.push({ check: "peer-ranges", detail: `the published peer ranges ${JSON.stringify(have)} differ from the manifest at the tag ${JSON.stringify(want)}` });

  // a clean install holds every entry point
  const installed = install(`${name}@${version}`);
  if ("error" in installed) findings.push({ check: "install", detail: installed.error });
  else {
    try {
      const missing = entryTargets(doc as Record<string, unknown>).filter((t) => !existsSync(join(installed.dir, "node_modules", name, t)));
      if (missing.length) findings.push({ check: "entry-missing", detail: `after a clean install these entry points are missing: ${missing.join(", ")}` });
    } finally {
      rmSync(installed.dir, { recursive: true, force: true });
    }
  }
  return findings;
}
