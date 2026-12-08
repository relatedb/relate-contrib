// The caller's label on a statement (ADR-001 amendment 2026-12-07, specs/015): a string a tool chooses so that a page can tell its
// statements from the tool's in the `statement` event.

/** The option's value, or a TypeError saying what it must be. */
export function readLabel(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value === "string") return value;
  throw new TypeError(`label must be a string, not ${JSON.stringify(value)}`);
}
