// A package's documentation file (FR-020): Markdown with a front matter holding a title and an order, using only the site
// components named in docs-site/components.json. The list is read from the site's main branch, so a section from an older tag
// keeps working when the site's components change.
import { parse } from "yaml";

export interface Section {
  title: string;
  order: number;
  body: string;
}

export type Validation = { ok: true; section: Section } | { ok: false; reason: string };

/** Component names used as `<Name` outside fenced code blocks. */
export function componentsUsed(body: string): string[] {
  const outside = body.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, "").replace(/`[^`\n]*`/g, "");
  return [...new Set([...outside.matchAll(/<([A-Z][A-Za-z0-9]*)[\s/>]/g)].map((m) => m[1]!))];
}

export function validateSection(file: string, text: string, components: string[]): Validation {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  if (!m) return { ok: false, reason: `${file}: no front matter (a title and an order are required)` };
  let meta: unknown;
  try {
    meta = parse(m[1]!);
  } catch (e) {
    return { ok: false, reason: `${file}: the front matter is not valid YAML (${(e as Error).message.split("\n")[0]})` };
  }
  const { title, order } = (meta ?? {}) as { title?: unknown; order?: unknown };
  if (typeof title !== "string" || title.trim() === "") return { ok: false, reason: `${file}: the front matter has no title` };
  if (typeof order !== "number" || !Number.isInteger(order)) return { ok: false, reason: `${file}: the front matter has no integer order` };
  const unknown = componentsUsed(m[2]!).filter((c) => !components.includes(c));
  if (unknown.length) return { ok: false, reason: `${file}: uses ${unknown.map((c) => `<${c}>`).join(", ")}, which the site does not publish (allowed: ${components.join(", ")})` };
  return { ok: true, section: { title: title.trim(), order, body: m[2]!.replace(/^\n+/, "") } };
}
