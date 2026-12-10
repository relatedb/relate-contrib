// The version a pnpm lockfile resolves for one dependency of one importer (FR-015). The lockfile lists, for each workspace folder
// (an importer), its dependencies and dev dependencies with the resolved version; peer suffixes in parentheses are dropped.
import { parse } from "yaml";

interface Entry {
  specifier?: string;
  version?: string;
}
interface Lock {
  importers?: Record<string, { dependencies?: Record<string, Entry>; devDependencies?: Record<string, Entry> }>;
}

export function resolvedVersion(lockText: string, importer: string, dependency: string): string | undefined {
  const lock = parse(lockText) as Lock;
  const imp = lock.importers?.[importer];
  const entry = imp?.dependencies?.[dependency] ?? imp?.devDependencies?.[dependency];
  const raw = entry?.version;
  if (typeof raw !== "string") return undefined;
  return raw.replace(/\(.*$/, "");
}
