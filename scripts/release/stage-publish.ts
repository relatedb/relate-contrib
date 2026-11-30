// Stage a packed tarball at the registry instead of publishing it live (ADR-013 amendment 2026-11-30, research R1 and R2). The
// registry holds the staged version privately until a maintainer approves it with two-factor authentication; this credential cannot.
// The tarball is extracted and staged from its folder, because the staging command packs the current directory.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface StageOptions {
  tarball: string;
  name: string;
  version: string;
  /** The command that runs the registry tool, `["npm"]` by default; a test passes a stand-in. */
  npm?: string[];
  summaryFile?: string;
}

export function stagePublish(opts: StageOptions): number {
  const { tarball, name, version, npm = ["npm"], summaryFile } = opts;
  const dir = mkdtempSync(join(tmpdir(), "stage-publish-"));
  const summary = (text: string): void => {
    console.log(text);
    if (summaryFile) appendFileSync(summaryFile, `${text}\n`);
  };
  try {
    const untar = spawnSync("tar", ["-xzf", tarball, "-C", dir], { encoding: "utf8" });
    if (untar.status !== 0) {
      summary(`Staging ${name}@${version} failed: the tarball could not be unpacked. Nothing was published.\n\n${untar.stderr}`);
      return untar.status ?? 1;
    }
    const [cmd, ...pre] = npm;
    const run = spawnSync(cmd!, [...pre, "stage", "publish", "--access", "public", "--provenance"], { cwd: join(dir, "package"), encoding: "utf8" });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim();
    if (run.status !== 0) {
      summary(`Staging ${name}@${version} failed (exit ${run.status}). Nothing was published.\n\n\`\`\`\n${output}\n\`\`\``);
      return run.status ?? 1;
    }
    summary(
      `Staged ${name}@${version}. It is not public until a maintainer approves it: open https://www.npmjs.com/package/${name}, the "Staged Packages" tab, or run \`npm stage list\` and \`npm stage approve <stage-id>\` (two-factor authentication).\n\nThe registry tool printed:\n\n\`\`\`\n${output}\n\`\`\``,
    );
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const flag = (n: string): string | undefined => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const tarball = flag("--tarball");
  const name = flag("--package");
  const version = flag("--version");
  if (!tarball || !name || !version) {
    console.error("stage-publish: --tarball, --package and --version are required");
    process.exit(2);
  }
  process.exit(stagePublish({ tarball, name, version, npm: flag("--npm")?.split(" "), summaryFile: process.env["GITHUB_STEP_SUMMARY"] }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
