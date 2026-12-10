import { defineConfig } from "astro/config";

// DOCS_BASE sets the base path: "/" at a root, "/relate-contrib/" at the default GitHub Pages address (ADR-014 2.1).
const base = process.env.DOCS_BASE ?? "/";
export default defineConfig({
  site: "https://relatedb.github.io",
  base,
  trailingSlash: "always",
  build: { format: "directory" },
});
