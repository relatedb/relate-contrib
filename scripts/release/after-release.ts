// The after-release reconcile (ADR-013 amendment 2026-11-30; specs/014): brings the repository's records in line with the registry.
// For each version tag on the main branch whose version is public and has no GitHub Release it verifies the published package, opens
// the blog issue for a minor or major version, and creates the Release last, so that a rerun after a partial failure completes what
// is missing. A tag whose version is still not public after seven days is noted once on a tracking issue.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import semver from "semver";
import { entryFor } from "./lib/changelog.js";
import { GitHub, HostUnreachable, type Host } from "./lib/github.js";
import { DEFAULT_REGISTRY, fetchVersions } from "./lib/registry.js";
import { verifyPublished, type Finding } from "./lib/verify-published.js";
import { repoRoot } from "./lib/workspace.js";

const TAG = /^(@relate\/contrib-[a-z][a-z0-9-]*)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;
const DAY = 24 * 60 * 60 * 1000;
export const AWAITING_LABEL = "release-awaiting-approval";
export const AWAITING_TITLE = "Releases awaiting approval";
export const BLOG_LABEL = "release-blog";

export interface Failure {
  tag: string;
  title: string;
  body: string;
}
export interface Result {
  created: string[];
  failures: Failure[];
  awaiting: string[];
}

export interface Deps {
  host: Host;
  /** `owner/name`, which the provenance must name. */
  repo: string;
  registry?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  dryRun?: boolean;
  /** The package's manifest and changelog as they were at the tag. */
  /** Tags to leave alone: versions published by hand before automated publishing, which have no provenance to verify. */
  skip?: ReadonlySet<string>;
  readAtTag: (tag: string, folder: string, file: "package.json" | "CHANGELOG.md") => string | null;
  verify?: (input: Parameters<typeof verifyPublished>[0]) => Promise<Finding[]>;
}

export async function reconcile(deps: Deps): Promise<Result> {
  const { host, repo, registry = DEFAULT_REGISTRY, fetchImpl, now = new Date(), dryRun = false, readAtTag, verify = verifyPublished, skip = new Set<string>() } = deps;
  const out: Result = { created: [], failures: [], awaiting: [] };
  for (const { name: tag, sha } of await host.listTags("@relate/contrib-")) {
    const m = TAG.exec(tag);
    if (!m || skip.has(tag)) continue;
    const [pkg, version] = [m[1]!, m[2]!];
    if (!(await host.isOnMain(sha))) continue;
    if (await host.hasRelease(tag)) continue;

    const known = await fetchVersions(pkg, registry, fetchImpl);
    if (known.status === "unreachable") throw new HostUnreachable(`the registry gave no answer for ${pkg}: ${known.detail}`);
    const isPublic = known.status === "ok" && known.versions.includes(version);

    if (!isPublic) {
      const age = now.getTime() - new Date(await host.commitDate(sha)).getTime();
      if (age < 7 * DAY) continue;
      out.awaiting.push(tag);
      if (dryRun) continue;
      const issue = (await host.findIssue(AWAITING_LABEL, AWAITING_TITLE, "open")) ?? (await host.createIssue(AWAITING_TITLE, "Version tags whose version is not on the registry a week after the tag: the reviewer's approval was not given, or the run failed.", [AWAITING_LABEL]));
      if (!(await host.listComments(issue.number)).some((c) => c.includes(`\`${tag}\``))) await host.addComment(issue.number, `\`${tag}\` is not on the registry. Its release run is waiting for a reviewer's approval, was not approved, or failed (a version that failed to publish needs a new version and tag).`);
      continue;
    }

    const folder = `packages/${pkg.replace("@relate/contrib-", "")}`;
    const manifestText = readAtTag(tag, folder, "package.json");
    const changelog = readAtTag(tag, folder, "CHANGELOG.md");
    const entry = changelog === null ? null : entryFor(changelog, version);
    const findings: Finding[] = manifestText === null ? [{ check: "registry", detail: `the manifest of ${pkg} could not be read at ${tag}` }] : await verify({ name: pkg, version, repo, manifestAtTag: JSON.parse(manifestText) as Record<string, unknown>, registry, fetchImpl });
    if (entry === null) findings.push({ check: "changelog", detail: `${folder}/CHANGELOG.md has no entry for ${version} at ${tag}` });
    if (findings.length) {
      out.failures.push({ tag, title: `Release ${tag} failed verification`, body: `The published ${pkg}@${version} did not match the repository at \`${tag}\`; no GitHub Release was created. The next run tries again.\n\n${findings.map((f) => `- **${f.check}**: ${f.detail}`).join("\n")}` });
      continue;
    }
    out.created.push(tag);
    if (dryRun) continue;
    if (semver.patch(version) === 0) {
      const title = `Blog: ${pkg} ${version}`;
      if (!(await host.findIssue(BLOG_LABEL, title, "all"))) await host.createIssue(title, `${pkg}@${version} is public. Write the release post.\n\n${entry}`, [BLOG_LABEL]);
    }
    await host.createRelease(tag, tag, entry!); // last: its presence marks the tag as recorded
  }
  return out;
}

function gitShow(root: string): Deps["readAtTag"] {
  return (tag, folder, file) => {
    try {
      return execFileSync("git", ["-C", root, "show", `refs/tags/${tag}:${folder}/${file}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return null;
    }
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const repo = flag("--repo") ?? process.env["GITHUB_REPOSITORY"];
  if (!repo) {
    console.error("after-release: --repo or GITHUB_REPOSITORY is required");
    process.exit(2);
  }
  try {
    const result = await reconcile({
      host: new GitHub(repo, process.env["GITHUB_TOKEN"]),
      repo,
      registry: flag("--registry"),
      now: flag("--now") ? new Date(flag("--now")!) : new Date(),
      dryRun: args.includes("--dry-run"),
      skip: new Set(JSON.parse(readFileSync(new URL("./legacy-tags.json", import.meta.url), "utf8")) as string[]),
      readAtTag: gitShow(repoRoot()),
    });
    console.log(args.includes("--json") ? JSON.stringify(result) : `created: ${result.created.join(", ") || "none"}\nfailures: ${result.failures.map((f) => f.tag).join(", ") || "none"}\nawaiting: ${result.awaiting.join(", ") || "none"}`);
  } catch (err) {
    console.error(`after-release: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
