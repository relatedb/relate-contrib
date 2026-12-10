# Implementation Plan: The Plain Documentation Site and Its Generation

Implements ADR-014 (accepted) 2.1 to 2.5, with the later 2.6 to 2.7 and the workflows left out (see [spec.md](spec.md)).

## Technical context

- Language and tools: TypeScript run with `tsx`, tests with Vitest (as `scripts/release`), `yaml` (already a root dev dependency) to read `pnpm-lock.yaml`.
- The site: Astro 7 with the MDX integration, static output, Pagefind (a dev dependency of `docs-site`) for the search index. No docs theme, no UI framework.
- Storage: none; the generator and the assembly read files and a git repository, and write files.
- Constraints: pages need no script except search and the theme choice (constitution III); no new runtime dependency in any published package; the release gate is unchanged.

## Layout

- `scripts/docs/` (new, tests in `scripts/docs/tests/`, config `vitest.config.ts`):
  - `lib/packages.ts`: the seven packages and their docs paths (built on `scripts/release/lib/workspace.ts`).
  - `lockfile.ts`: `resolvedVersion(lock, importer, dependency)` from `pnpm-lock.yaml`.
  - `matrix.ts`: `buildMatrix(root)` returns rows `{ package, engineRange, frameworkName, frameworkRange, testedAgainst, outOfRange }` (FR-014, FR-015); `docs-site/src/data/matrix.json` is its output.
  - `readme.ts`: `renderReadme(pkg, parts)` from one template, `generateReadmes(root)`, errors for a missing or empty author file (FR-016, FR-017).
  - `check-readmes.ts`: the release check, `release:check-readmes [--package <name>]`, exit 1 and the first difference (FR-018).
  - `sections.ts`: front matter and component validation (`validateSection`, FR-020); `docs-site/components.json` is the published list.
  - `assemble.ts`: `assembleSections({ root, git, out, previous })` (FR-021 to FR-024) with an injectable git runner, a fixture git repository in the tests, `.sections/` output, a `report.json`.
  - `trace/check-trace.ts`: every FR and SC has a test tagged `covers-docs:`.
- `docs-site/` (new, private workspace package, `@relate/contrib-docs-site`): `astro.config.mjs` (base from `DOCS_BASE`), `src/styles/tokens.css` and `base.css`, `public/fonts/` and `LICENSES.md`, `src/layouts/Base.astro` (with `chrome`), `src/components/` (Header, Footer, Search, Callout, PackageLink), `src/pages/` (landing, package index, matrix, examples, sections, sitemap), `src/content.config.ts` (a glob loader over `.sections/`), `components.json`.
- `packages/<name>/docs/` (new): `description.md`, `example.md`, `getting-started.md` and the guides and reference moved out of the README; `packages/<name>/README.md` becomes the generated page.
- Root: scripts `docs:generate`, `docs:assemble`, `docs:build`, `test:docs`, `test:docs-site`, `test:docs-trace`, `release:check-readmes`; the last joins `release:check` and the `release` and `release-checks` workflows beside `check-publishable`; `docs-site` joins `pnpm-workspace.yaml`.

## Per-package sources (FR-015)

| Package | Framework | Tested-against source (lockfile importer) |
|---|---|---|
| core | none (engine only) | not applicable; the row says so |
| astro | `astro` | `packages/astro` (its resolved dev dependency; the conformance site is not a workspace package) |
| nextjs | `next` | `packages/nextjs/conformance-site` |
| observable | `@observablehq/framework` | `packages/observable/conformance-site` |
| sveltekit | `@sveltejs/kit` | `packages/sveltekit/conformance-site` |
| react-admin | `react-admin` | `demos/react-admin` |
| phaser | `phaser` | `packages/phaser` (its resolved dev dependency) |

## Decisions of the plan

- A section is Markdown or MDX; the validator reads front matter (`title`, `order`) and every JSX tag in the body against `components.json`, so the published list is data, not convention.
- `assembleSections` takes a `GitRunner` (`listTags`, `show`, `ls`), so the tests use a real temporary git repository and the site build uses the repository's own.
- The site reads assembled sections from `docs-site/.sections/` (ignored by git). The build runs `docs:assemble` first; with no release tag carrying `docs/` every section comes from the working tree, labelled unreleased (ADR-014 2.5).
- Link checking and the no-script checks use the built HTML read with a small parser; the theme script is tested by running its text against a stub `document`; no browser is needed in this specification.
- Moving READMEs (FR-019, SC-006): a script test splits each existing README by heading into `docs/`, and a one-off check proves every sentence is present afterwards; the moved text is committed, the check stays as a test over the committed files against the previous README text kept in a fixture list of sentences.

## Constitution check

I (decisions before code): implements ADR-014, cites it. II: no package code changes; the core's README is regenerated like the others. III: the pages work without script; search and theme are the only script. V: every requirement gets a tagged test; the trace script checks it. VI: untouched. The release gate and tag rules are unchanged; one check is added (FR-018).
