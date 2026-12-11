---
title: "@relate/contrib-nextjs reference"
order: 2
---

## Overview

Next.js (app router) integration for `@relate/contrib-web`. It publishes graphs built from a site's content as revision-named static files, carries small graphs inside pages, and ties each graph's client to React components. The core does the rest: the worker, loading, faults, status.

Implements [ADR-005](https://github.com/relatedb/relate-contrib/blob/main/design/adr/ADR-005-next-adapter.md). Needs Next 16, React 19, `@relate/contrib-web` and `@relate/relate-wasm` (all peer dependencies). Static export and the Node server are supported; the pages router, edge and serverless runtimes are not.

## Rules worth knowing

- **Provider placement.** The provider is cheap (it creates no client and starts no worker), but its module graph is in the bundle of every page under it. A site that wants pages without graphs to carry none of it mounts the provider in the layout of the sections that use graphs, not in the root layout. The relate-wasm binary is only fetched when a client is made.
- **Placeholder first.** `useGraph` returns `null` and `useQuery` returns `{ status: "idle", rows: null, error: null }` on the server and on the first client render, so the markup matches and hydration warns of nothing. The client is asked for in an effect. A page that uses no hook pays nothing.
- **Lifetimes.** A visit graph is made once and never destroyed by navigation. A registered page graph is shared by its holders and destroyed one task after the last one unmounts (so React's development double mount ends nothing), and at once when the document ends (`pagehide`, except when the browser keeps the page for the back button). Two consecutive pages that both ask for it in the same commit share one client.
- **Inline graphs.** `<GraphData id page document config />` (server; `page` is the page's path, for error messages, since a server component cannot read its own route without becoming dynamic) writes a validated `<script type="application/json" data-relate-graph>` into the page: no descriptor, no revision, no stored copy. Ask for it by name with the same hooks. A page can carry several; a second use of a name, an invalid document, and a name that is also registered fail the render (the server's check of the last depends on `catalog()` having run in the process, so the browser repeats it and refuses such a graph too). Under `cacheComponents` a hidden earlier page's element can stay in the document; the lookup takes the only match, else the first whose parent is visible.
- **Direct lookup.** `graph(id)` returns a visit graph for code outside components. It refuses page graphs and inline graphs, and is available once the provider has mounted (a later task or an event handler, not a child's first effect).
- **Determinism.** Next builds in several processes, and each evaluates a source. The same content gives the same revision in all of them, whatever the order of keys, nodes and links; a source that does not fails the build, naming the graph.
- **Base path.** The catalog's and the descriptor's locations include it, in a static export and for the Node server.
- **Static export hosting.** Serve the router's `.txt` payloads as `text/x-component`, or the router falls back to full page loads.
- **Testing aids.** Both hooks and `graph` accept `{ navigation, descriptor }` to override the profile or the descriptor location, each changing only what it names; the provider accepts `navigation`.

## Layout, tests

`src/` (`index.ts`, `env.ts`, `server/`, `client/`), `tests/` (unit, build, browser, package, trace), `conformance-site/` (an unpublished Next app built once per profile, as a server build and as an export, plus a `cacheComponents` build and a base-path build). The shared build code lives in `@relate/contrib-web/build`.

```sh
pnpm test:next                # unit, build and development-server tests
pnpm test:next-browsers       # Playwright in Chromium, Firefox and WebKit
pnpm test:next-conformance    # the core's conformance runner over the conformance site
pnpm test:next-package        # a clean Next project outside the repository, both bundlers
pnpm test:next-trace          # every requirement and success criterion has a passing, tagged test
```

`REL_ONLY=client-routing,multi-page` limits the builds Playwright makes and serves (names are in `playwright.config.ts`).
