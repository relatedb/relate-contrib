# Feature Specification: The Plain Documentation Site and Its Generation

**Feature Branch**: `docs-site`
**Created**: 2026-12-10
**Status**: Draft
**Input**: User description: "ADR-014 (accepted): build the plain documentation site and the generation for the published packages."
**Derived From**: ADR-014 (design/adr/ADR-014-documentation-site.md)

## Summary

A visitor who finds one of the seven published packages should reach a page that says what it is for, which engine and framework versions it supports, and how to start in their framework. This specification delivers that site and the generation behind it: a static documentation site with a section per package, a support matrix and a package page (the README) generated from each package's manifest, the main website's visual language, and the logic that assembles a package's section from its release tag. It delivers the plain site only. Publishing it, routing issues and graph features are separate specifications.

## User Scenarios & Testing

### User Story 1 - A visitor finds their package and starts (Priority: P1)

A developer on Astro, Next.js, SvelteKit, Observable Framework, react-admin or Phaser opens the site's landing page, sees the seven packages named with a sentence each, follows the one for their framework, and reaches a getting-started that takes them from installation to a first graph on a page without reading the core's reference first.

**Why this priority**: This is the problem the documentation exists to solve; every other part serves it.

**Independent Test**: Build the site, open the landing page with scripting disabled, follow the link for each framework, and reach that framework's getting-started and the core's reference with real links only.

**Acceptance Scenarios**:

1. **Given** the built site, **When** a visitor opens the landing page, **Then** it names the seven packages with one sentence each and links to each package's section.
2. **Given** a framework's getting-started, **When** a visitor reads it, **Then** it states the install command with its peers and a minimal example, and links to the core's reference for what it does not explain.
3. **Given** any page of the site, **When** a visitor follows its links with no script running, **Then** every link in the page's navigation and body works.

---

### User Story 2 - A visitor checks what is supported (Priority: P1)

A developer asks "will this work with my engine and framework?" and finds, in one table, each package's supported engine range, its framework version range, the framework version it was tested against, and what a version outside the range means.

**Why this priority**: The supported ranges are what a visitor cannot find anywhere today, and they change with each engine release.

**Independent Test**: Generate the matrix from the real manifests and lockfiles and compare each row with the package's declared peer ranges and the resolved framework version; change a manifest range in a fixture and see the matrix change.

**Acceptance Scenarios**:

1. **Given** the workspace, **When** the matrix is generated, **Then** it has one row per published package with the engine range and the framework range read from that package's manifest.
2. **Given** a package with a conformance site, **When** the matrix is generated, **Then** its tested-against framework version is the version that site's lockfile resolves.
3. **Given** a manifest whose peer range changes, **When** the matrix is generated again, **Then** its row changes with it and nothing else is edited by hand.

---

### User Story 3 - An npm package page is complete and consistent (Priority: P2)

A developer lands on a package's npm page and finds, in the same order on every package: what it is, the install command with its peers, a minimal example, its matrix row, and links to its documentation, examples, changelog and support route.

**Why this priority**: The npm page is the first place many visitors see; consistency across seven packages is what the generation provides.

**Independent Test**: Generate each package's README from its manifest, its two author files and the shared template; check the committed README equals it, and that a hand-edited README makes the release check fail.

**Acceptance Scenarios**:

1. **Given** a package with `docs/description.md` and `docs/example.md`, **When** its README is generated, **Then** the README carries the description, the install command with peers, the example, the matrix row and the links, in that order.
2. **Given** a committed README that differs from the generated one, **When** the release checks run, **Then** they fail and name the package and the first difference.
3. **Given** a package without one of the two author files, **When** its README is generated, **Then** generation fails and names the missing file.

---

### User Story 4 - A maintainer's package documentation becomes a section (Priority: P2)

A maintainer keeps a package's guides and reference next to its code. The site build takes each package's section from the package's documentation directory at its newest release tag, and from the main branch, labelled "unreleased", while no tag carries one.

**Why this priority**: It decides what a visitor reads for the version they have installed; it is the logic the publishing workflow will later call.

**Independent Test**: Run the assembly against a fixture git repository with tags, with and without `docs/` directories, and a failing section; check which source each section came from, its label, and the last good section kept on failure.

**Acceptance Scenarios**:

1. **Given** a package whose newest release tag has a `docs/` directory, **When** its section is assembled, **Then** the content comes from that tag and the section names the version.
2. **Given** a package whose newest release tag has no `docs/` directory, **When** its section is assembled, **Then** the content comes from the main branch and the section is labelled unreleased.
3. **Given** a package with two minor versions released, **When** the site is assembled, **Then** it has the section for the newest release and for the newest release of the previous minor, and no other.
4. **Given** a section that fails to assemble, **When** the site is assembled, **Then** the failure is reported with the package and tag and the last good section is kept.

---

### User Story 5 - The site looks like the project and works without script (Priority: P3)

The site uses the main website's visual language (Night by default, Day by choice or system setting), a page shell with a skip link, header, footer and search, and is readable and navigable with no script. Search and the theme choice are the only parts that use script.

**Why this priority**: It makes the site read as one project and keeps it usable when scripts or the engine fail.

**Independent Test**: Build the site, load pages with scripting disabled and enabled, toggle the theme, and run the search index.

**Acceptance Scenarios**:

1. **Given** a visitor with no theme chosen and a system preference for light, **When** a page loads, **Then** it shows Day; with a stored choice, it shows the choice.
2. **Given** scripting disabled, **When** a visitor uses the site, **Then** the package index and the sitemap give a route to every page.
3. **Given** the built site, **When** the search index is queried for a term in a guide, **Then** the page is found.

### Edge Cases

- A package's `docs/` directory has a file with no front matter, a duplicate order, or a component the published list does not name: the assembly reports it and does not publish that section.
- The base path is empty (served at a root) or a sub-path: every internal link, asset and the search index still resolve.
- A package has no conformance site (Phaser, react-admin): the tested-against version comes from the documented fallback, and a missing fallback fails the matrix and names the package.
- A package manifest has no engine peer range (react-admin and Phaser declare `*`): the matrix says the package does not load the engine itself and shows its peer on the core.
- A package has only one release: the site shows that one.
- A tag name that does not parse as `<package name>@<version>` is ignored with a report, not an error.

## Requirements

### Functional Requirements

#### The site

- **FR-001**: A private workspace package `docs-site/` MUST build a static site with its own layout and no documentation theme.
- **FR-002**: The site MUST be buildable with a base path set by a setting; every internal link, asset and search entry MUST resolve under a root base and under a sub-path base.
- **FR-003**: The site MUST have a landing page naming the seven published packages with one sentence each and a link to each package's section.
- **FR-004**: The site MUST have, for the core and for each of Astro, Next.js, SvelteKit, Observable Framework, react-admin and Phaser, a getting-started that states the install command with its peers and a minimal example.
- **FR-005**: The site MUST have the core client reference and a reference for each package's options, and links to runnable examples (the demo and the conformance sites).
- **FR-006**: The site MUST link to the main website from every page's header.
- **FR-007**: Every page MUST be readable and every link in its navigation and body MUST work with no script running.
- **FR-008**: The site MUST publish a package index page and a sitemap that list every page.
- **FR-009**: The site MUST include a static full-text search index built when the site is built; the search MUST be the only part of the page, besides the theme choice, that needs script.

#### The visual language

- **FR-010**: The design tokens MUST be copied from the main website into `docs-site/src/styles/tokens.css`, with a header comment naming the origin repository, the file path and the commit, and with the token names unchanged.
- **FR-011**: The three fonts (Relate Sans, Relate Mono, Relate Pixel) MUST be copied with their `LICENSES.md` unchanged.
- **FR-012**: Night MUST be the default theme; Day MUST apply when the visitor chose it or, with no choice, when the system asks for it; a choice MUST be saved and applied before the page paints.
- **FR-013**: The page shell MUST have search-engine metadata, a skip link, a header, a footer, search, and a `chrome` option that lets a section replace the header.

#### The generation

- **FR-014**: A generator under `scripts/docs/` MUST produce the support matrix with one row per published package: the engine range and the framework range from the package's manifest, the tested-against framework version, and what a version outside the range means.
- **FR-015**: The tested-against version MUST be read from the lockfile of the package's conformance site; for a package without one, from the lockfile of the react-admin demo or the package's resolved development dependency, as the plan names per package.
- **FR-016**: The generator MUST produce each package's README from one shared template, the package's manifest, and the two author files `packages/<name>/docs/description.md` and `packages/<name>/docs/example.md`. The README MUST carry, in order, the description, the install command with its peers, the example, the package's matrix row, and links to its documentation section, its examples, its changelog and its support route.
- **FR-017**: Generation MUST fail, naming the package and the file, when an author file is missing or empty.
- **FR-018**: The committed README of each package MUST equal the generated one, and a check in the existing release checks MUST fail, naming the package and the first difference, when it does not.
- **FR-019**: The content of each package's existing README that is not in the generated page MUST be moved into `packages/<name>/docs/` as guides and reference; no sentence of the existing READMEs MAY be lost.
- **FR-020**: A package's documentation file MUST be Markdown with front matter holding a title and an order, and MUST use only the site components named in a published list; the assembly MUST report a file that does not.

#### The assembly

- **FR-021**: The assembly MUST take a package's section from the package's `docs/` directory at its newest release tag, and from the main branch, labelled unreleased, when that tag has none.
- **FR-022**: The site MUST include, for each package, the section of its newest release and of the newest release of its previous minor version (below 1.0, the `0.x` number); a package with one minor shows its newest release only.
- **FR-023**: A section that fails to assemble MUST be reported with the package, the tag and the reason, and the last good section MUST be kept in the output.
- **FR-024**: Each section MUST name the version it describes, and the package's npm page MUST link to the section for its own version.
- **FR-025**: The assembly MUST NOT be part of any release job and MUST NOT change the release gate; only FR-018's check runs with the release checks.

#### Verification

- **FR-026**: Every requirement and success criterion MUST have a passing test tagged `covers-docs: <ID>`, checked by a trace script like the other features'.

### Key Entities

- **Package**: one of the seven published packages, with a manifest, a docs directory, an optional conformance site and release tags.
- **Section**: the documentation of one package at one version, with its source (a tag or the main branch) and its label (released or unreleased).
- **Matrix row**: a package's engine range, framework range, tested-against version and out-of-range meaning.
- **Package page**: a package's generated README.

## Success Criteria

### Measurable Outcomes

- **SC-001**: From the landing page, a visitor reaches any package's getting-started in two links and the core reference in two links, with no script.
- **SC-002**: Changing a package's peer range in its manifest changes its matrix row and its generated README on the next generation, and no other file needs an edit.
- **SC-003**: A hand edit to a package's README is caught by the release checks on every one of the seven packages.
- **SC-004**: All seven packages' generated READMEs have the same section order, checked by comparing their headings.
- **SC-005**: The built site passes a link check at the root base and at a sub-path base with zero broken internal links.
- **SC-006**: Every sentence of the seven existing READMEs is found in the package's generated README or in its `docs/` files.
- **SC-007**: With scripting disabled, every page of the site is reachable from the package index.
- **SC-008**: A section that fails to assemble does not remove the last good section; the output differs from the previous build only by the failed section's report.

## Assumptions

- Astro 7 is used, the same major as `@relate/contrib-astro` and the main website; the site does not use the adapter in this specification (graph features come later).
- The main website's repository is at `../relate-web` and is only read; its commit at the time of copying is recorded in `tokens.css`.
- Fonts are carried under the main website's names; their licence (SIL OFL 1.1) allows it (ADR-014).
- The hosting address is the default GitHub Pages address; the base path is a setting.
- Out of scope: the workflow that publishes the site and the after-release dispatch, the Pages deployment, the issue forms and the labelling workflow, graph features, and a shared tokens package.
- The release process, gate and workflows are unchanged except for the one added check (FR-018).
