// Builds the site once per base path into its own directory and reads the pages back as text.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const siteRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const repo = join(siteRoot, "..");

export interface Built {
  base: string;
  dir: string;
  /** URL path (under the base, starting with "/") to file text, for every HTML page. */
  pages: Map<string, string>;
}

const cache = new Map<string, Built>();

export function build(base: string): Built {
  const hit = cache.get(base);
  if (hit) return hit;
  const dir = join(siteRoot, base === "/" ? "dist-test-root" : "dist-test-sub");
  execFileSync("pnpm", ["exec", "tsx", "scripts/docs/assemble.ts", "--out", "docs-site/.sections"], { cwd: repo, stdio: "ignore" });
  // vitest sets BASE_URL, MODE, DEV, PROD and SSR in its own environment; they must not reach the child build
  const { BASE_URL: _b, MODE: _m, DEV: _d, PROD: _p, SSR: _s, VITEST: _v, ...inherited } = process.env;
  const env = { ...inherited, DOCS_BASE: base };
  execFileSync("pnpm", ["exec", "astro", "build", "--outDir", dir], { cwd: siteRoot, env, stdio: "ignore" });
  const pages = new Map<string, string>();
  const walk = (d: string): void => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".html")) pages.set(`/${relative(dir, p).replace(/index\.html$/, "")}`, readFileSync(p, "utf8"));
    }
  };
  walk(dir);
  const built = { base, dir, pages };
  cache.set(base, built);
  return built;
}

const SCRIPT = /<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi;

/** The page's script elements (any case, any attributes). */
export function scripts(html: string): { body: string; text: string }[] {
  return [...html.matchAll(SCRIPT)].map((m) => ({ body: m[0].replace(/^<script\b[^>]*>/i, "").replace(/<\/script\b[^>]*>$/i, ""), text: m[0] }));
}

/** The page with its script elements removed, repeated until none is left. */
export function withoutScripts(html: string): string {
  let out = html;
  for (let prev = ""; prev !== out; ) { prev = out; out = out.replace(SCRIPT, ""); }
  return out;
}

/** The internal link targets of a page: every href and src that starts with "/" or is relative, minus anchors, query strings and externals. */
export function links(html: string): string[] {
  const body = withoutScripts(html);
  return [...body.matchAll(/\b(?:href|src)="([^"#?]*)[^"]*"/g)].map((m) => m[1]!).filter((u) => u && !/^[a-z][a-z0-9+.-]*:/i.test(u));
}

export const exists = (b: Built, urlPath: string): boolean => {
  const rel = urlPath.replace(/^\//, "");
  const f = join(b.dir, rel);
  return existsSync(f) && (statSync(f).isFile() || existsSync(join(f, "index.html")));
};
