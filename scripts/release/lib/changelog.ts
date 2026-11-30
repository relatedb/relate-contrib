// A version's entry in a package's CHANGELOG.md (the changesets tool writes one `## <version>` heading per version).
/** The text under `## <version>`, up to the next `## ` heading; null when there is no such entry or it is empty. */
export function entryFor(changelog: string, version: string): string | null {
  const lines = changelog.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${version}`);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  const text = lines.slice(start + 1, end).join("\n").trim();
  return text === "" ? null : text;
}
