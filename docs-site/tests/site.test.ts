// covers-docs: FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, SC-001, SC-005, SC-007
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { build, exists, links, siteRoot, type Built } from "./helpers/build.js";

const SLUGS = ["web", "astro", "nextjs", "observable", "sveltekit", "react-admin", "phaser"];
let root: Built;
let sub: Built;
beforeAll(() => {
  root = build("/");
  sub = build("/relate-contrib/");
});

/** An internal link resolved against the page it is on and the build's base path, as a path under the output directory. */
function resolve(b: Built, from: string, url: string): string | null {
  const baseless = (p: string) => (b.base === "/" ? p : p.startsWith(b.base) ? `/${p.slice(b.base.length)}` : null);
  if (url.startsWith("/")) return baseless(url);
  return new URL(url, `http://x${b.base === "/" ? from : b.base.replace(/\/$/, "") + from}`).pathname.replace(b.base === "/" ? "" : b.base.replace(/\/$/, ""), "");
}

describe("the site is a static Astro project with its own layout", () => {
  it("is private and depends on no documentation theme", () => {
    const pkg = JSON.parse(readFileSync(join(siteRoot, "package.json"), "utf8"));
    expect(pkg.private).toBe(true);
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps).toContain("astro");
    expect(deps.filter((d) => /starlight|vitepress|docusaurus|theme/i.test(d))).toEqual([]);
  });
});

describe("the base path", () => {
  for (const [name, get] of [["a root base", () => root], ["a sub-path base", () => sub]] as const) {
    it(`resolves every internal link, asset and search entry under ${name}`, () => {
      const b = get();
      const broken: string[] = [];
      for (const [path, html] of b.pages) {
        for (const url of links(html)) {
          const target = resolve(b, path, url);
          if (target === null) broken.push(`${path} -> ${url} (outside the base ${b.base})`);
          else if (!exists(b, target)) broken.push(`${path} -> ${url}`);
        }
      }
      expect(broken).toEqual([]);
      expect(b.pages.size).toBeGreaterThan(20);
      // the search UI is found under the base too
      expect(readFileSync(join(b.dir, "pagefind/pagefind-entry.json"), "utf8")).toContain("version");
      expect(b.pages.get("/")!).toContain(`data-base="${b.base}"`);
    });
  }
});

describe("the pages", () => {
  it("name the seven packages on the landing page, each with a link to its section", () => {
    const html = root.pages.get("/")!;
    for (const s of SLUGS) {
      expect(html).toContain(`@relate/contrib-${s}`);
      expect(links(html)).toContain(`/packages/${s}/`);
    }
  });

  it("reach any package's getting-started in two links and the core reference in two links, with no script", () => {
    for (const s of SLUGS) {
      const overview = root.pages.get(`/packages/${s}/`)!;
      const gs = links(overview).find((l) => l.endsWith("/getting-started/"));
      expect(gs, `${s}: getting-started`).toBeDefined();
      expect(root.pages.get(gs!)!).toMatch(/<h[12]/);
    }
    const ref = links(root.pages.get("/packages/web/")!).find((l) => l.endsWith("/reference/"));
    expect(ref).toBeDefined();
    expect(root.pages.has(ref!)).toBe(true);
  });

  it("have a getting-started and an options reference for each package, and the examples page links the examples", () => {
    for (const s of SLUGS) {
      const overview = links(root.pages.get(`/packages/${s}/`)!);
      expect(overview.some((l) => l.endsWith("/getting-started/")), s).toBe(true);
      expect(overview.some((l) => l.endsWith("/reference/")), s).toBe(true);
    }
    const ex = root.pages.get("/examples/")!;
    expect(ex).toContain("demos/react-admin");
    expect(ex).toContain("conformance-site");
  });

  it("link to the main website from every page's header", () => {
    for (const [path, html] of root.pages) {
      if (path.startsWith("/pagefind")) continue;
      expect(/<header[\s\S]*?https:\/\/relatedb\.ai\/[\s\S]*?<\/header>/.test(html), path).toBe(true);
    }
  });

  it("read with no script: the content and every navigation link are in the HTML", () => {
    for (const [path, html] of root.pages) {
      const text = html.replace(/<script\b[\s\S]*?<\/script>/g, "");
      expect(text, path).toContain("<main");
      expect(/<nav[\s\S]*?<a href=/.test(text), path).toBe(true);
    }
    expect(root.pages.get("/packages/web/0.1.8/getting-started/")!).toContain("createSiteClient");
  });

  it("publish a package index and a sitemap that list every page, and every page is reachable from the package index by links alone", () => {
    const listed = new Set(links(root.pages.get("/sitemap/")!));
    const pages = [...root.pages.keys()].filter((p) => !p.startsWith("/pagefind"));
    for (const p of pages) if (p !== "/404/") expect(listed.has(p) || p === "/sitemap/", `sitemap lacks ${p}`).toBe(true);
    const seen = new Set<string>();
    const queue = ["/packages/"];
    while (queue.length) {
      const p = queue.pop()!;
      if (seen.has(p) || !root.pages.has(p)) continue;
      seen.add(p);
      for (const l of links(root.pages.get(p)!)) queue.push(l);
    }
    const unreachable = pages.filter((p) => !seen.has(p));
    expect(unreachable).toEqual([]);
  });
});

describe("search", () => {
  it("is a static index built with the site, and the only script besides the theme choice", () => {
    expect(readFileSync(join(root.dir, "pagefind/pagefind-entry.json"), "utf8")).toContain("languages");
    const html = root.pages.get("/")!;
    // the page's scripts are the theme choice, the search loader and nothing else; neither fetches or runs the engine
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]! + m[0]);
    for (const s of scripts) expect(/localStorage|pagefind|PagefindUI|theme/i.test(s), s.slice(0, 80)).toBe(true);
    expect(html).not.toMatch(/relate_bg|relate-wasm|new Worker/);
  });
});
