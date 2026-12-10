// covers-docs: FR-010, FR-011, FR-012, FR-013
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { build, siteRoot, type Built } from "./helpers/build.js";

let root: Built;
beforeAll(() => {
  root = build("/");
});
const tokens = readFileSync(join(siteRoot, "src/styles/tokens.css"), "utf8");
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

describe("tokens and fonts", () => {
  it("copy the tokens with an origin comment naming repository, file and commit, names unchanged", () => {
    expect(tokens.slice(0, 600)).toMatch(/github\.com\/relatedb\/relate-web/);
    expect(tokens.slice(0, 600)).toMatch(/src\/styles\/base\.css/);
    expect(tokens.slice(0, 600)).toMatch(/commit [0-9a-f]{40}/);
    for (const name of ["--surface-0", "--surface-3", "--ink", "--ink-muted", "--brand", "--line", "--rel", "--term-kw"]) expect(tokens).toContain(`${name}:`);
    const origin = join(siteRoot, "../../relate-web/src/styles/base.css");
    if (existsSync(origin)) {
      const names = (t: string) => new Set([...t.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]!));
      const theirs = names(readFileSync(origin, "utf8"));
      for (const n of names(tokens)) expect(theirs.has(n), n).toBe(true);
    }
  });

  it("carry the three fonts and their licences, unchanged", () => {
    for (const f of ["relate-sans", "relate-mono", "relate-pixel"]) expect(existsSync(join(siteRoot, `public/fonts/${f}.woff2`)), f).toBe(true);
    expect(readFileSync(join(siteRoot, "public/fonts/LICENSES.md"), "utf8")).toMatch(/Open Font License/);
    const origin = join(siteRoot, "../../relate-web/public/fonts");
    if (existsSync(origin)) for (const f of ["LICENSES.md", "relate-sans.woff2", "relate-mono.woff2", "relate-pixel.woff2"]) expect(sha(join(siteRoot, "public/fonts", f)), f).toBe(sha(join(origin, f)));
    const html = root.pages.get("/")!;
    for (const family of ["Relate Sans", "Relate Mono", "Relate Pixel"]) expect(html).toContain(family);
  });
});

describe("theme", () => {
  const html = () => root.pages.get("/")!;
  const inline = () => /<script>(try\{var t=localStorage[\s\S]*?)<\/script>/.exec(html())![1]!;

  it("is Night by default: no theme set, dark tokens at the root, Day only by choice or by the system", () => {
    expect(html()).not.toMatch(/<html[^>]*data-theme/);
    expect(tokens).toMatch(/:root \{[\s\S]*?color-scheme: dark/);
    expect(tokens).toContain(':root[data-theme="light"]');
    expect(tokens).toMatch(/@media \(prefers-color-scheme: light\)\s*\{\s*:root:not\(\[data-theme="dark"\]\)/);
  });

  it("applies a saved choice before paint and ignores anything else; the toggle saves the choice", () => {
    const run = (stored: string | null) => {
      const doc = { documentElement: { dataset: {} as Record<string, string> } };
      const storage = { getItem: () => stored };
      new Function("document", "localStorage", inline())(doc, storage);
      return doc.documentElement.dataset.theme;
    };
    expect(run("light")).toBe("light");
    expect(run("dark")).toBe("dark");
    expect(run(null)).toBeUndefined();
    expect(run("purple")).toBeUndefined();
    const picker = readFileSync(join(siteRoot, "src/components/ThemeSwitch.astro"), "utf8");
    expect(picker).toContain("localStorage.setItem('theme'");
  });
});

describe("the page shell", () => {
  it("has search-engine metadata, a skip link, a header, a footer and search", () => {
    const html = root.pages.get("/matrix/")!;
    for (const part of ['<meta name="description"', 'rel="canonical"', 'property="og:title"', 'class="skip" href="#main"', "<header", "<footer", 'id="search"', 'id="search-open"', 'id="main"']) expect(html, part).toContain(part);
  });

  it("lets a section replace the header through the chrome option", () => {
    const base = readFileSync(join(siteRoot, "src/layouts/Base.astro"), "utf8");
    expect(base).toMatch(/chrome\?: "site" \| "section"/);
    expect(base).toMatch(/chrome === "section" \? <slot name="header"/);
  });
});
