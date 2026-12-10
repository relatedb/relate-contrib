// Which package an issue form's body names (ADR-014 2.6). An issue form renders each field under a "### <label>" heading; the "Package"
// field is a dropdown, so its value is one of the packages. Only a value from the fixed list counts; any other text gives no label.
// The issue's text is data here: it is read from an environment variable and compared, never put into a command.
//
// usage: ISSUE_BODY=... tsx scripts/docs/package-label.ts   (prints `pkg:<name>`, or nothing)
import { fileURLToPath } from "node:url";

/** The packages an issue can name, by the short name that follows `pkg:`. */
export const PACKAGES = ["web", "astro", "nextjs", "observable", "sveltekit", "react-admin", "phaser"] as const;
export const PACKAGE_LABEL_COLOR = "1d76db";

/** The npm name of a package, as the form's dropdown shows it. */
export const packageName = (short: string): string => `@relate/contrib-${short}`;

/** `pkg:<name>` for the package the body's "Package" field names, or null. */
export function packageLabel(body: string): string | null {
  const m = /^###\s+Package\s*\r?\n+\s*([^\r\n]*)/m.exec(body);
  if (!m) return null;
  const value = m[1]!.trim();
  const short = PACKAGES.find((p) => packageName(p) === value);
  return short ? `pkg:${short}` : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const label = packageLabel(process.env["ISSUE_BODY"] ?? "");
  if (label) console.log(label);
}
