# Tasks: The Plain Documentation Site and Its Generation

Implements ADR-014. Tests carry `covers-docs: <ID>` in their first lines. Order: generation, then the README move, then the assembly, then the site, then the trace.

## Phase 1: Setup

- [X] T001 Add `scripts/docs/` with `vitest.config.ts`, `package.json` scripts `test:docs`, `docs:generate`, `docs:assemble`, `docs:build`, `test:docs-site`, `test:docs-trace`, `release:check-readmes`; add `docs-site` to `pnpm-workspace.yaml`.
- [ ] T002 [P] Create `docs-site/` (package.json private, Astro 7, MDX, Pagefind, tsconfig, `.gitignore` for `.sections/` and `dist/`).

## Phase 2: The matrix and the README generator (US2, US3)

- [X] T003 `scripts/docs/lockfile.ts`: `resolvedVersion` from `pnpm-lock.yaml`; test against fixtures (FR-015).
- [X] T004 `scripts/docs/matrix.ts`: `buildMatrix`; tests for engine range, framework range, tested-against per package, no engine range, missing source failing (FR-014, FR-015, SC-002).
- [X] T005 `scripts/docs/readme.ts` and `scripts/docs/template.ts`: `renderReadme`, `generateReadmes`; tests for order, missing and empty author file (FR-016, FR-017, SC-004).
- [X] T006 `scripts/docs/check-readmes.ts` and its wiring in root `package.json` (`release:check`), `.github/workflows/release.yml` and `release-checks.yml`; tests including a hand-edited README failing on each package (FR-018, FR-025, SC-003).

## Phase 3: Move the READMEs (US3)

- [X] T007 For each of the seven packages, write `packages/<name>/docs/description.md`, `example.md`, `getting-started.md`, and move the rest of the README into `docs/` as guides and reference with front matter (FR-004, FR-005, FR-019).
- [X] T008 Generate and commit the seven READMEs and `docs-site/src/data/matrix.json`; test that every sentence of the previous READMEs is in a generated README or a `docs/` file (FR-019, SC-006).

## Phase 4: Assembly (US4)

- [X] T009 `scripts/docs/sections.ts` and `docs-site/components.json`: validate front matter, order and components (FR-020).
- [X] T010 `scripts/docs/assemble.ts`: sections from the newest tag or the main branch, previous minor, version labels, failure report and last good kept; tests on a temporary git repository (FR-021 to FR-024, SC-008).

## Phase 5: The site (US1, US5)

- [ ] T011 [P] Copy tokens, fonts and `LICENSES.md` from `../relate-web` into `docs-site/` with the origin comment; add `base.css` (FR-010, FR-011).
- [ ] T012 `docs-site/src/layouts/Base.astro`, Header, Footer, Search, theme script; tests of the theme logic and the shell (FR-012, FR-013, FR-006).
- [ ] T013 Pages: landing, package index, matrix, examples, section routes, sitemap; base path helper (FR-001 to FR-003, FR-005, FR-008, FR-002).
- [ ] T014 Build script with Pagefind; site tests over the built HTML: no-script links, base-path link check at root and sub-path, search index present, package index reaches every page (FR-007, FR-009, SC-001, SC-005, SC-007).

## Phase 6: Trace and polish

- [ ] T015 `scripts/docs/trace/check-trace.ts` and `test:docs-trace`; add to `test:traces-all`; run in `release-checks` with `--static`.
- [ ] T016 Docs: `docs/releasing.md` (the new check), a note in `CLAUDE.md`; run `pnpm release:check`, `test:docs`, `test:docs-site`, `test:docs-trace`, and the packages' `test:package` for the changed READMEs.
