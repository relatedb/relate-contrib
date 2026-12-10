---
id: RFC-010
title: Finding, Learning and Getting Help with the Published Packages
status: draft
created: 2026-12-10
adrs: []
---

# RFC-010: Finding, Learning and Getting Help with the Published Packages

## 1. Summary

A published package is only useful to someone who can find it, tell whether it fits their project, get it working, and get an answer when it does not. For a family of packages that depend on one another, those four steps depend on a shared body of material: what the packages are for, which versions of the database engine and of each web framework they support, how to start in each framework, and where a question or a bug report should go.

Seven npm packages share a core (`@relate/contrib-web`, which hosts the embedded graph database in a web page) and add six integrations: Astro, Next.js, Observable Framework, SvelteKit, react-admin and Phaser. Each package's only public material today is a README written for someone already reading the repository, and the repository gives a visitor no routing between a question, a bug and a feature request. This RFC defines what a visitor should be able to do with these packages, what material and channels that needs, and whether it belongs in one repository with one documentation site or in one repository per package.

## 2. Problem / Motivation

The packages have been public since 2026-11-23, and five were re-released on 2026-12-08. What a visitor meets today:

- **No entry point.** The repository has no top-level README, no contributing guide and no support statement. Its description is one line ("Integrations with TS/JS frameworks"), it carries one topic, and it has no homepage URL.
- **Package pages point back at the repository.** Each package manifest's `homepage` is the package's README on GitHub. The READMEs run from 66 lines (Phaser) to 330 (the core) and cite design records by path (for example `design/adr/ADR-004-astro-adapter.md` in the Astro README), which only someone with the repository checked out can follow.
- **No per-framework path.** The core's README documents the client API; an Astro, Next.js, SvelteKit or Observable user finds a configuration snippet in the adapter's README and has to read the core's README to learn what a graph, a lifetime or a navigation profile is.
- **No support matrix.** Each package declares a peer range on the engine (`>=1.3.0 <1.7.0` for the five that load it) and on its framework, but nothing states those ranges for a reader or says what "supported" means. The ranges moved on 2026-12-08, and the only record is a changelog line.
- **No search across the packages**, and no site on which to search.
- **No routing.** Issues are enabled and Discussions are not. There are no issue templates, and the label set (`bug`, `question`, `documentation`, plus the release lane's labels) has no per-package labels, so an issue about the Next.js adapter looks the same as one about the core.
- **Runnable examples are findable only by path.** `demos/react-admin` and a conformance site per framework adapter (an unpublished sample site that every adapter is tested against) exist, and nothing in a package's public material links to them.

The cost is borne by the first-time visitor, who must read the repository to learn what a package page should have told them, and by the maintainers, who have no way to separate questions from bugs, or to see which package a report concerns, without reading each one.

A structural question sits underneath these gaps. A package that needs its own release cadence or its own community may move to its own repository (that is the convention for integrations, and the reason a path explorer demo became the separate `hextant` project). Whether the same logic applies to every package, to give each its own documentation site, is open.

## 3. Goals

- A visitor who searches for the packages reaches a page that says what they are for, within one step of an npm package page.
- Every package page states, before the first code sample: what the package is, what to install, a minimal working example, the engine and framework versions supported, and where to go for the full documentation and for help.
- A visitor on a given framework can follow one path, from installation to a working per-page graph, without first reading the core's reference.
- The supported engine and framework versions of each package are stated in one place per package, and that statement changes in the same change that changes the range.
- A question, a bug and a feature request each have a destination, and each report records which package it concerns.
- Documentation stays correct as releases happen: a release does not ship documentation that describes a different version, and a changed range or interface is visible to a documentation check.

## 4. Non-Goals

- Documentation of the engine itself. The engine has its own documentation; the package documentation links to it and states which engine version it was written against.
- Choosing a documentation tool, a hosting service or a template. Those are decisions for a child ADR.
- A paid or staffed support channel, or service-level promises about response time.
- Writing the missing content (guides, tutorials, a reference). This RFC settles the shape that content takes and where it lives.
- Splitting the packages into repositories for reasons other than documentation and support. Release cadence and contributor communities are already governed by the convention described above.

## 5. Proposed Approach (high-level)

### 5.1 One repository, or one per package

Two directions follow from the question in section 2.

**One repository, one documentation site.** The repository stays as it is. A single site, built from it and published from it, has a section per package, a getting-started per framework, and one search across all of them. Packages stay in one workspace, so a change that crosses the core and the adapters is still one reviewed change, and the release process, the shared conformance sites and the engine-follow lane stay single instances.

**One repository per package, each with its own site.** Each package carries its own site, issues and discussions. Discoverability is per package, and a package's contributors and users meet only their own package.

Both directions are weighed against the same evidence. A change to the core's statement attribution, for example, touched the core and several adapters in a single reviewed change, and the conformance sites and the release gate exist once. With seven repositories those become seven changes, seven copies of the release tooling and seven registry trust configurations. Per-package repositories pay off where a package has its own cadence or community, which at present is the exception.

The recommended direction is one repository and one site. This RFC leaves the final choice to review, because the argument for per-package sites is strongest for packages with their own audiences, such as react-admin and Phaser (see 7.1).

### 5.2 The material a visitor needs

Whatever the repository structure, five kinds of material are needed:

1. **A landing page** that names the packages, says what each is for in a sentence, and sends a visitor to the one that fits their framework.
2. **A getting-started per framework**, from installation to a first graph on a page, written for someone who has not read the core's reference.
3. **A reference** for the core's client, and for each package's options, kept next to the code it describes.
4. **A support matrix**: for each package, the engine range and the framework versions it supports, and what a version outside the range means.
5. **Examples a visitor can run**, linked from the guides, drawn from the demos and conformance sites that already exist.

### 5.3 What a package page carries

An npm package page, the first thing many visitors see, should carry the same short set of things on every package: one sentence on what the package is, the install command with its peers, a minimal example that runs, the support matrix row for that package, and links to its documentation, its examples, its changelog and its support channel. A package page should read as complete without a link to repository paths.

### 5.4 Routing questions and bugs

A report should say which package it concerns and what kind it is. The routes needed are a bug report, a feature request and a question, with the package recorded on each. Questions have a place that is not the issue tracker, so the tracker holds work to do. Which of these the repository offers, and how a report becomes a labelled issue, are for a child ADR to settle (see 7.4).

### 5.5 Keeping documentation correct

Documentation drifts when nothing connects it to what ships. Three connections are worth having: a package's support statement is derived from, or checked against, its declared ranges; the examples in the documentation run in the same checks as the code (the conformance sites already run in CI); and a release publishes the documentation for the version it releases, so that a visitor on an older version can still read its documentation. How far each goes is for the ADR.

## 6. Alternatives Considered

- **Improve the READMEs and stop there.** Rejected as the whole answer: a README on a package page cannot hold a landing page, a getting-started per framework, a search across packages and a support matrix for seven packages. It remains part of the answer, as the package page's content (5.3).
- **Host the documentation in the engine's documentation.** Rejected: the engine's site would need to carry the framework-specific guides, which change with each package release. The engine site should link in.
- **A repository per package, each with its own documentation site.** Weighed in 5.1. Not recommended as the default, kept as the path for a package that earns it.
- **A wiki or discussion pages as documentation.** Rejected: neither is versioned with a release or checked against the code.

## 7. Open Questions

7.1. Is the same structure right for every package? react-admin and Phaser have audiences outside the web-framework integrations, and may belong in a section, or a site, of their own. Does RFC-008's rule for leaving the repository (own cadence, or an interface stable across a second consumer) also decide where documentation lives, or is documentation separate from that decision?

7.2. Where should the support matrix live, and which of its facts should be computed from the manifests rather than written by hand (the engine range, the framework version range), so that a changed range cannot leave the matrix stale?

7.3. How should documentation be versioned? A site that describes only the newest release will mislead a visitor on an older one, while a site that keeps every version costs maintenance. What is the support window for the older ones?

7.4. Which support channels should the repository offer (issue templates per package, Discussions, a security contact), and who answers? The maintainer group is small, and a channel nobody watches is worse than none.

7.5. How are package pages kept consistent (5.3) without seven hand-edited READMEs drifting apart: generated from a shared template, or checked by a release-time test?

7.6. Is a top-level README and a contributing guide part of this work, or separate? A visitor arriving at the repository, not a package, currently finds neither.

7.7. Should the repository's own presentation (description, topics, homepage URL) point at the documentation site, and should the packages' `homepage` fields move from the GitHub README to the site once it exists?

## 8. ADRs

_(populated automatically as `/adr-create` links ADRs to this RFC)_
