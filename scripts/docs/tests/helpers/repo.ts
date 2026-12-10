// A throwaway copy of what the docs scripts read: each package's manifest, README and docs/, and the lockfile.
import { cpSync, existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "../../../release/lib/workspace.js";

export function makeRepo(): string {
  const real = repoRoot();
  const root = mkdtempSync(join(tmpdir(), "docs-repo-"));
  cpSync(join(real, "pnpm-lock.yaml"), join(root, "pnpm-lock.yaml"));
  for (const name of readdirSync(join(real, "packages"))) {
    const src = join(real, "packages", name);
    if (!existsSync(join(src, "package.json"))) continue;
    const dst = join(root, "packages", name);
    cpSync(join(src, "package.json"), join(dst, "package.json"));
    cpSync(join(src, "README.md"), join(dst, "README.md"));
    cpSync(join(src, "docs"), join(dst, "docs"), { recursive: true });
  }
  return root;
}
