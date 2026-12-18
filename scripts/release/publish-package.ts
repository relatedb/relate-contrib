// Publish a packed tarball directly, with provenance and the registry's trusted publishing (ADR-013 amendment 2026-12-08, specs/017).
// The release workflow runs it in the `npm-publish` environment, with no approval step after the tag; no token is stored or passed. Staging
// (stage-publish.ts) is kept for a lane that proposes releases without a person's tag, and is not called from here.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface PublishOptions {
  tarball: string;
  name: string;
  version: string;
  /** The command that runs the registry tool, `["npm"]` by default; a test passes a stand-in. */
  npm?: string[];
  summaryFile?: string;
  /** The commit the release was made from, for the summary. */
  sha?: string;
}

export function publishPackage(opts: PublishOptions): number {
  const { tarball, name, version, npm = ["npm"], summaryFile, sha } = opts;
  const summary = (text: string): void => {
    console.log(text);
    if (summaryFile) appendFileSync(summaryFile, `${text}\n`);
  };
  const [cmd, ...pre] = npm;
  // no --tag (the version goes to `latest`), no token, no retry: a version that is already there fails with the registry's message
  const run = spawnSync(cmd!, [...pre, "publish", tarball, "--access", "public", "--provenance"], { encoding: "utf8" });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim();
  if (run.status !== 0) {
    summary(`Publishing ${name}@${version} failed (exit ${run.status}). Nothing was published.\n\n\`\`\`\n${output}\n\`\`\``);
    return run.status ?? 1;
  }
  summary(`Published ${name}@${version}${sha ? ` from ${sha}` : ""}. The version is public: https://www.npmjs.com/package/${name}/v/${version}\n\nThe registry tool printed:\n\n\`\`\`\n${output}\n\`\`\``);
  return 0;
}

function main(): void {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const tarball = flag("--tarball");
  const name = flag("--package");
  const version = flag("--version");
  if (!tarball || !name || !version) {
    console.error("publish-package: --tarball, --package and --version are required");
    process.exit(2);
  }
  process.exit(publishPackage({ tarball, name, version, npm: flag("--npm")?.split(" "), summaryFile: process.env["GITHUB_STEP_SUMMARY"], sha: process.env["GITHUB_SHA"] }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
