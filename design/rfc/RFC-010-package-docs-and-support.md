---
id: RFC-010
title: Finding, Learning and Getting Help with the Published Packages
status: review
created: 2026-12-10
adrs: [ADR-014]
---

# RFC-010: Finding, Learning and Getting Help with the Published Packages

## 1. Summary

A published package is only useful to someone who can find it, tell whether it fits their project, get it working, and get an answer when it does not. For a family of packages that depend on one another, those four steps depend on a shared body of material: what the packages are for, which versions of the database engine and of each web framework they support, how to start in each framework, and where a question or a bug report should go.

Seven npm packages share a core (`@relate/contrib-web`, which hosts the embedded graph database in a web page) and add six integrations: Astro, Next.js, Observable Framework, SvelteKit, react-admin and Phaser. Each package's only public material today is a README written for someone already reading the repository, and the repository gives a visitor no routing between a question, a bug and a feature request. What a visitor should be able to do with these packages, the material and channels that needs, and whether it belongs in one repository with one documentation site or in one repository per package, are the open matters.

## 2. Problem / Motivation

The packages have been public since 2026-11-23, and five were re-released on 2026-12-08. What a visitor meets today:

- **No entry point.** The repository has no top-level README, no contributing guide and no support statement. Its description is one line ("Integrations with TS/JS frameworks"), it carries one topic, and it has no homepage URL.
- **Package pages point back at the repository.** Each package manifest's `homepage` is the package's README on GitHub. The READMEs run from 66 lines (Phaser) to 330 (the core), and six of the seven (all but Phaser's) cite a design record by path (for example `design/adr/ADR-004-astro-adapter.md` in the Astro README), which only someone with the repository checked out can follow.
- **No per-framework path.** The core's README documents the client API; an Astro, Next.js, SvelteKit or Observable user finds a configuration snippet in the adapter's README and has to read the core's README to learn what a graph, a lifetime or a navigation profile is.
- **No support matrix.** Each package declares a peer range on the engine (`>=1.3.0 <1.7.0` for the five that load it) and on its framework, but nothing states those ranges for a reader or says what "supported" means. The ranges moved on 2026-12-08, and the only record is a changelog line.
- **No search across the packages**, and no site on which to search.
- **No routing.** Issues are enabled and Discussions are not. There are no issue templates, and the label set (`bug`, `question`, `documentation`, plus labels used by the automated engine and release checks) has no per-package labels, so an issue about the Next.js adapter looks the same as one about the core.
- **Runnable examples are findable only by path.** `demos/react-admin` and a conformance site per framework adapter (an unpublished sample site that every adapter is tested against) exist, and nothing in a package's public material links to them.

The cost falls on a first-time visitor, who must read the repository to learn what a package page should have told them, and on the maintainers, who cannot tell a question from a bug, or see which package a report concerns, without reading each one. No report or question that these gaps caused has been recorded yet, so the evidence is the state of the material above, not a count of lost visitors.

A structural question sits underneath these gaps. A package that needs its own release cadence or its own community may move to its own repository (that is the convention for integrations, and the reason a path explorer demo became the separate `hextant` project). Whether the same logic applies to every package, to give each its own documentation site, is open.

## 3. Goals

- A visitor who searches for the packages reaches a page that says what they are for, within one step of an npm package page.
- Every package page states, before the first code sample: what the package is, what to install, a minimal working example, the engine and framework versions supported, and where to go for the full documentation and for help.
- A visitor on a given framework can follow one path, from installation to a working per-page graph, without first reading the core's reference.
- The supported engine and framework versions of each package appear in one place per package. That statement changes in the same change that changes the range, and a check fails when the two disagree.
- A question, a bug and a feature request each have a destination, and each report records which package it concerns.
- The repository has a top-level README and a contributing guide, so a visitor who arrives at the repository rather than at a package learns what it holds and where to go.
- A release publishes the documentation for the version it releases, and a visitor on an older version can still read what applied to it.

## 4. Non-Goals

- Documentation of the engine itself. The engine has its own documentation; the package documentation links to it and states which engine version it was written against.
- Choosing a documentation tool, a hosting service or a template. Those are decisions for a child ADR.
- A paid or staffed support channel, or service-level promises about response time.
- Writing the missing content (guides, tutorials, a reference). The shape that content takes and where it lives is what is open here.
- Splitting the packages into repositories for reasons other than documentation and support. Release cadence and contributor communities are already governed by the convention described above.

## 5. Proposed Approach (high-level)

### 5.1 One repository, one documentation site

The packages stay in one repository, and one documentation site is built from it and published from it. The site has a section per package, a getting-started per framework, and one search across all of them. Packages stay in one workspace, so a change that crosses packages is still one reviewed change, and the release process, the shared conformance sites and the automated check that tests every package against each new engine release stay single instances.

The alternative is one repository per package, each with its own site, issues and discussions. The evidence favours one repository. When the supported engine moved on 2026-12-08, the peer ranges of five packages changed in a single reviewed change, and one release process published them in dependency order. With seven repositories that is seven changes, seven copies of the release tooling and seven registry trust configurations. Per-package repositories pay off where a package has its own cadence or community, which at present is the exception.

react-admin and Phaser have audiences outside the web-framework integrations, and are sections of the one site like the rest. A package moves out only when the existing rule for leaving the repository applies (its own release cadence, or an interface stable across a second consumer, set out in RFC-008); where its documentation lives follows from that move and is not decided separately.

### 5.2 The material a visitor needs

Five kinds of material are needed:

1. **A landing page** that names the packages, says what each is for in a sentence, and sends a visitor to the one that fits their framework.
2. **A getting-started per framework**, from installation to a first graph on a page, written for someone who has not read the core's reference.
3. **A reference** for the core's client, and for each package's options, kept next to the code it describes.
4. **A support matrix**: for each package, the engine range and the framework versions it supports, and what a version outside the range means. The ranges are generated from each package's manifest, so a changed range changes the matrix in the same change.
5. **Examples a visitor can run**, linked from the guides, drawn from the demos and conformance sites that already exist and from the community demos planned in RFC-005.

### 5.3 What a package page carries

An npm package page, the first thing many visitors see, carries the same short set of things on every package: one sentence on what the package is, the install command with its peers, a minimal example that runs, the support matrix row for that package, and links to its documentation, its examples, its changelog and its support channel. A package page should read as complete without a link to repository paths.

The common parts (install, the matrix row, the links and the support route) are generated from the package's manifest and one shared template, so the seven pages cannot drift apart. The package author writes the description and the example. The manifest fields that feed the page (`homepage`, description, keywords) are part of it, and the packages' `homepage` and the repository's own presentation (description, topics, homepage URL) point at the documentation site once it exists.

### 5.4 Routing questions and bugs

A report says which package it concerns, what version, and what kind it is. The repository offers an issue template per package (a bug report and a feature request, and a question as a third kind if the ADR keeps it), each applying a per-package label. The repository does not offer Discussions or a security contact for now: a channel nobody watches is worse than none, and the maintainer group is small. A security route can be added later without changing the rest.

### 5.5 Keeping documentation correct, and versioned

Documentation drifts when nothing connects it to what ships. Three connections are worth having: a package's support statement is generated from its declared ranges (5.2); the examples in the documentation run in the same checks as the code (the conformance sites already run in CI); and a release publishes the documentation for the version it releases. The release process that decides what a release publishes, and which manifest fields it requires, is the subject of RFC-009; documentation joins that process.

The site shows the newest release of each package and the previous minor release. All packages are below 1.0 and change quickly, so a window of two minors matches how long a version stays useful. Documentation for older versions stays readable in the repository at the release tag, and each package page links to the section for its own version.

### 5.6 Relation to the main website

The documentation is a separate site published from this repository on each release. The project's main website (kept in a separate repository, `relate-web`) links to it, and so does each package's `homepage`. Documentation therefore keeps the packages' release cadence, which the connections in 5.5 depend on, and a visitor crosses between two sites by a link.

## 6. Alternatives Considered

- **Improve the READMEs and stop there.** Rejected as the whole answer: a README on a package page cannot hold a landing page, a getting-started per framework, a search across packages and a support matrix for seven packages. It remains part of the answer, as the package page's content (5.3).
- **Documentation as Markdown in the repository, without a site.** Rejected: the repository gives no search across packages and no landing page, and links between packages break outside GitHub.
- **Host the documentation in the engine's documentation.** Rejected: the engine's site would need to carry the framework-specific guides, which change with each package release. The engine site links in.
- **Host the guides as a section of the project's main website**, or mirror the built documentation into it. Rejected for now: guides would publish on the website's schedule, or depend on a sync between two repositories, which weakens the connection to each release in 5.5. One visitor path across the engine and its integrations is the benefit given up, and the link in 5.6 is its replacement.
- **A repository per package, each with its own documentation site.** Weighed in 5.1. It is the path for a package that earns it by the existing rule, not the default.
- **Separate guides, or separate sites, for react-admin and Phaser now.** Rejected: nothing in their release cadence or contributor base yet differs from the other packages.
- **Every release of every package kept as a versioned site.** Rejected: seven independently released packages make the version picker large and the build long. Two minors are kept; older documentation is at the tag.
- **Hand-written package pages checked at release, or generated blocks inside hand-written pages.** Rejected: the first catches omissions but not drift in wording, the second mixes generated and written text in one file.
- **A wiki or discussion pages as documentation.** Rejected: neither is versioned with a release or checked against the code.

## 7. Open Questions

7.1. Where does the support matrix get the framework versions a package was tested against, as opposed to the declared peer range? The conformance sites' lockfiles are a candidate source.

7.2. Does the set of issue templates include a question template (5.4), given that Discussions is not offered and questions would otherwise arrive as bug reports?

## 8. ADRs

- [ADR-014](../adr/ADR-014-documentation-site.md): the documentation site for the published packages.
