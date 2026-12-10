// Where the documentation site and the repository are (ADR-014 2.1, 2.4). The site is served at the repository's default
// GitHub Pages address; a move to another address changes the constants here and the packages' `homepage`.
export const REPO_URL = "https://github.com/relatedb/relate-contrib";
export const DOCS_URL = "https://relatedb.github.io/relate-contrib/";

/** A package's folder name under `packages/`, from its published name: `@relate/contrib-astro` is `astro`. */
export const slugOf = (name: string): string => name.replace(/^@relate\/contrib-/, "");
