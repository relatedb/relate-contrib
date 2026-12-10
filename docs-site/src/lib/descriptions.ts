import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The first sentence of the package's author-written description (packages/<slug>/docs/description.md), links reduced to their text. */
export function firstSentence(slug: string): string {
  const text = readFileSync(join(process.cwd(), "..", "packages", slug, "docs", "description.md"), "utf8").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  const m = /^.*?[.!?](?=\s|$)/s.exec(text);
  return (m ? m[0] : text).replace(/\s+/g, " ");
}
