---
id: ADR-014
title: The documentation site for the published packages
status: proposed
rfcs: [RFC-010]
created: 2026-12-10
---

# ADR-014: The documentation site for the published packages

## 1. Context

Seven packages are public on npm, and the only documentation a visitor reaches is each package's README: 66 lines (`@relate/contrib-phaser`) to 330 (`@relate/contrib-web`), written for a reader who already has the repository open. Each package manifest's `homepage` points at that README on GitHub. Nothing states the engine and framework versions a package supports except the manifest's peer ranges (`@relate/relate-wasm` at `>=1.3.0 <1.7.0` for the five packages that load the engine). Issues arrive with no record of which package they concern: the repository has no issue templates, no per-package labels, and Discussions is off.

The same repository holds what a documentation site needs to be correct: the packages' manifests, runnable examples (`demos/react-admin`, and a conformance site per framework adapter, an unpublished sample site that each adapter is tested against), the release workflows, and the Astro adapter, `@relate/contrib-astro` (Astro 7, static output only). The project's main website, `relate-web` (a separate repository), is also built with Astro 7.4 and carries a design language (tokens, three fonts, a page shell) that a documentation site should share.

Several constraints shape the decision. Package documentation changes with each package release, so it has to publish on that cadence and stay correct against the manifests. A package page on npm must read as complete without repository paths. A docs failure must not stop a package from being released. The engine runs in a Web Worker and can fail, so graph-backed features on documentation pages cannot be required to read them.

RFC-010 settled the direction: one repository, one site with a section per package, a generated support matrix, generated common parts of each package page, issue templates per package, and a separate site that the main website links to. This record fixes how that is built.

## 2. Decision

### 2.1 One site, built with Astro, in this repository

The site is an Astro 7 project in a new directory, `docs-site/`, a private package in the pnpm workspace (not published). It uses plain Astro with its own layout, not a documentation theme. It builds to static files and is published to GitHub Pages from this repository by a workflow.

Its content is: a landing page that names the packages and sends a visitor to the one for their framework; a getting-started per framework (Astro, Next.js, SvelteKit, Observable Framework, react-admin, Phaser) and for the core; the core's client reference; each package's options reference; the support matrix (2.4); and links to runnable examples (the demos and the conformance sites). Each package's section is its own entry in the site, with its guides and reference kept next to the package's code in `packages/<name>/docs/`, so a change to a package and its documentation are one reviewed change.

The site is built with a configurable base path, because the hosting address is not fixed (see 5). Full-text search is a static index produced when the site builds, so it needs no server and works on GitHub Pages. Pagefind is the recommended tool. Querying the index needs script; the package index and the sitemap are the route for a visitor without it. Graph-backed search is a later increment (2.7).

### 2.2 Visual language copied from the main website

The site's look is the main website's. The design tokens in `relate-web/src/styles/base.css` are copied once into `docs-site/src/styles/tokens.css`, together with the three fonts (Relate Sans, Relate Mono, Relate Pixel) and their `LICENSES.md`. The copied file begins with a comment naming its origin (the `relate-web` repository, the path, and the commit it was copied at). The token names stay unchanged (`surface-0` to `surface-3`, `ink`, `ink-muted`, `brand`, `line`, `rel`, `term-*`), so a later change to the main website's tokens can be compared with a plain diff. Night is the default theme; Day applies through `data-theme="light"` or the system setting, and a chosen theme is saved in `localStorage`, as on the main website.

The fonts are Geist, Geist Mono and Pixelify Sans, all under the SIL Open Font License 1.1, which allows embedding, subsetting and redistribution. The copied `LICENSES.md` keeps their copyright notices.

The page shell follows the main website's base layout: a head with search-engine metadata, a skip link, a header, the page, a footer, site search, and a `chrome` option that lets a section replace the header. Moving from copied tokens to a shared package that both sites import is a later option, not decided here.

### 2.3 Navigation

The first shape of navigation is: the packages (a section each), the guides by framework, the support matrix, the examples, and a link back to the main website. The header links to the main website's home. The shape is expected to change with use, and no part of it is fixed here beyond the link back. The site is separate from the main website: the main website links to it, and each package's `homepage` and the repository's own presentation (description, topics, homepage URL) point at it once it exists. The main website's maintainers list repositories that carry the `relate` topic, and curate the list by hand, so this repository appears on its `/projects/` page as one entry. The decision does not depend on that arrangement. The packages are not listed individually.

### 2.4 Generated content

Two things are generated from each package's manifest, in a script under `scripts/docs/`.

- **The support matrix.** One row per package: the engine range, the framework peer range, and what a version outside the range means. It is written into the site and into each package's page. A framework's "tested against" versions need a source other than the peer range; the conformance sites' lockfiles are the candidate (see 5).
- **The common parts of each npm package page.** The README of each package is generated from one shared template. It carries, in this order: the package's one-sentence description, the install command with its peers, a minimal example, the package's matrix row, and links to its documentation section, its examples, its changelog and its support route. The package author writes two files, `packages/<name>/docs/description.md` and `packages/<name>/docs/example.md`; everything else on the page comes from the manifest and the template. The existing long READMEs move to the package's documentation section as its guides and reference. The generated README is committed, because npm packs the committed file, and a release check fails when the committed README differs from what the generator produces. That check can block a release, because the README ships in the package tarball; no other documentation check does.

### 2.5 Versioning and publishing

The site shows, for each package, the section for its newest release and for the newest release of its previous minor version. Below 1.0 a "minor" is the `0.x` number, so a package with only `0.1.*` releases shows its newest release alone until a `0.2` exists. Older documentation is readable in the repository at the release tag, and each package page links to the section for its own version.

A package's section is assembled from the package's `docs/` directory at the release tag. The site's own source (layout, landing page, cross-package guides, tokens, and the components a section may use) is taken from the main branch. No release tag carries a `docs/` directory yet, so a package whose newest release has none has its section built from the main branch and labelled "unreleased", until the package is released with a `docs/` directory. The generated README on its npm page serves meanwhile.

A section is Markdown with a small front matter (a title and an order). It may use only the site components named in a list the site publishes, and that list is versioned with the site, so a section from an older tag keeps working when the site's components change. A section that fails to assemble from its tag is reported, and the last good section stays in the published site.

A documentation workflow builds and publishes the site in two cases: when the site's source changes on the main branch, and after a release is verified. The after-release workflow, which runs hourly and confirms that a released version is public and creates its GitHub Release, dispatches the documentation workflow only when it has newly verified a release, handing over the package and tag. A release's documentation therefore appears within about an hour of the release. This adds a dispatch to the after-release workflow and so amends ADR-013.

The documentation workflow is not part of the release gate. A failure files a tracking issue through the failure-report action (the repository's action that opens or updates an issue when a workflow fails) and never blocks, delays or reverses a package release.

### 2.6 Routing questions and bugs

The repository gets two issue forms, a bug report and a feature request. Each requires a package, chosen from a list, and a version. A small workflow applies the label `pkg:<name>` (for example `pkg:astro`) when an issue opens, from the chosen package. The labels are created for the seven packages. The workflow reads the chosen package only as a value from a fixed list and never interpolates an issue's text into a command. Discussions and a security contact are not offered for now. Whether a question form is included is open (see 5).

### 2.7 The site uses the Astro adapter, as an enhancement

The site uses `@relate/contrib-astro` where it adds value, built from the main branch of the workspace, so it may run an adapter version newer than the newest release. Every graph feature is progressive enhancement: pages read and navigate with real links and no script, and a failure of the engine or its worker leaves the page intact.

It proceeds in two steps. First the plain site: the landing page, the guides, the generated matrix and the package sections. Then graph features, one at a time:

1. Runnable Cypher cells in the guides, from the adapter's inline graphs.
2. The support matrix as a graph that a visitor can query.
3. A site graph for related-page navigation, which depends on the site-graph and navigation design that is not decided here.

Friction found while using the adapter is recorded as an issue with a label for dogfooding, so it feeds the adapter's own specifications.

## 3. Alternatives Considered

- **A documentation theme (Starlight).** Starlight 0.43.2 supports Astro 7 (it peers on `astro ^7.2.10`, checked 2026-12-10), so compatibility does not rule it out. Rejected for now: the theme's look would have to be bent to the main website's tokens, it has no built-in versioning, so the two-minor window would be our own work either way, and the generated matrix and package pages fit a custom layout directly. A theme remains an option if the maintenance of the layout outweighs these.
- **A generator other than Astro (Docusaurus, VitePress).** Rejected: the site could not use the Astro adapter, which removes the dogfooding exercise, and it would share neither a language nor a version with the main website.
- **Sharing the tokens as a package now.** Rejected: it needs a published or workspace-shared package and a release path for it before the first page exists. Copying with a stated origin lets the site start, and the names are kept for a later move to a package.
- **Publishing the documentation inside the release workflow as a gate.** Rejected: a documentation failure would block a package release, and the release workflow would need the site's build tools.
- **Building the whole site from the main branch.** Rejected: unreleased changes to a package would appear in its section, so the page would describe a version that no one can install.
- **Building every package's section from every release.** Rejected: seven independently released packages make the version list and the build time grow without bound. Two minors are kept, and older documentation is at the tag.
- **One issue form per package and per kind.** Rejected: fourteen forms crowd GitHub's issue chooser. A package list in two forms, with a label applied from the choice, gives the same routing.
- **Generating the README at pack time and not committing it.** Rejected: GitHub's view of a package would show no README, and a reviewer could not see the effect of a manifest change on the page in the diff. The cost is the check that the committed file matches.
- **Generated blocks inside hand-written READMEs.** Rejected: it mixes generated and written text in one file, and a hand edit inside a generated region is lost without warning.

## 4. Consequences

- A new private workspace package, `docs-site/`, a docs workflow, an issue-labelling workflow, issue forms, and `scripts/docs/` for generation are added. Enabling GitHub Pages for the repository is a one-time setting only a maintainer can make.
- Every package's long README must be split: the guides and reference move into `packages/<name>/docs/`, and the README becomes the short generated page. This is the largest piece of work and is per package.
- The release gains one check that can block a release: the committed README must equal the generated one. A package whose docs build fails does not block its release.
- The copied tokens and fonts can drift from the main website's. Names are unchanged so drift is visible in a diff, and the origin comment records the commit.
- Assembling sections from release tags means the site build reads more than one commit. A section that fails to assemble from a tag is reported, and the previous good section is kept in the published site.
- The site is a long-lived consumer of the adapter, so friction found there arrives as issues against the adapter.
- Follow-up work: `docs/releasing.md` and the release checks describe the new README check; the after-release workflow gains the dispatch (an ADR-013 amendment); the Pages deployment needs its own permissions and environment; the labelling workflow needs `issues: write` and runs on untrusted issue text (2.6). The site, the generation and the workflows are specified and built through Spec Kit, one specification for the plain site and the generation, one for the release and issue workflows, and one per graph feature.
- A visitor crosses between two sites (the main website and this one) by a link. Documentation keeps each package's release cadence in exchange.

## 5. Open Items for the Maintainers

- **The hosting address:** a custom domain or the default GitHub Pages address, which sets the site's base path.
- **A question form:** whether the issue forms include a question kind, given that Discussions is not offered.
- **The source of "tested against" framework versions:** the conformance sites' lockfiles are the candidate; a hand-maintained list would be the alternative.
- **A documentation theme:** Astro 7 compatibility is no longer the question (see 3); whether to prefer a theme over the custom layout is the maintainers' call.
- **The fonts under the project's names:** the licence permits redistribution; confirm the maintainers are content to carry the fonts under the names "Relate Sans", "Relate Mono" and "Relate Pixel".

## 6. Related

- RFCs: RFC-010 (this decision's parent); RFC-009, whose release process the documentation workflow follows (ADR-013); RFC-008, whose rule for a package leaving the repository decides where its documentation would then live; RFC-005, whose community demos are linked as examples.
