---
title: "@relate/contrib-observable reference"
order: 2
---

## Overview

Implements [ADR-006](https://github.com/relatedb/relate-contrib/blob/main/design/adr/ADR-006-observable-adapter.md). Needs Observable Framework 1.x, `@relate/contrib-web` and `@relate/relate-wasm` (all peer dependencies). Static builds and the preview server are supported.

Framework has no plugin interface, so the package is three entries you call from your own files:

- `@relate/contrib-observable/loader`: helpers for **data loaders** (scripts in `docs/data/` that Framework runs and publishes under hashed names). They place the relate-wasm binary and the core's worker and publish a graph's document and descriptor.
- `@relate/contrib-observable`: `open`, which creates the core's client for a graph and ties it to a cell.
- `@relate/contrib-observable/results`: the normalization, the graph shape for a force layout, and the `cypher` tagged template (re-exported by the main entry).

## Lifetime

The client is destroyed when the cell's `invalidation` resolves and when the page hides, and a page restored from the browser's back-forward cache reloads once. Open a graph in a cell that reads no input: an input a cell reads re-runs it, which destroys the client and opens a new worker each time. A page may open any number of graphs; each is independent, with its own worker. Framework pages are separate documents, so only the core's per-page profile applies; there is no `navigation` option.

## Cell rules (Framework's, not this package's)

- A cell cannot define a variable named `document` (or another global): `SyntaxError: Global 'document' cannot be redefined`.
- A top-level `await` inside the body of a loop is not detected; the cell compiles as non-async and its file attachments are not registered. Write `await db.ready` instead of a polling loop.
- A mistake in a cell shows in the page where its output would be, not in the build. Only a loader stops a build.
- Framework publishes only the files its cells name in literal `FileAttachment(...)` calls, here or in a module they import (paths in a module are relative to it).

## Workspace sites

A Framework site that installs these packages from a workspace must not link them as plain directories outside the site: the bundler fails with `Could not resolve entry module`. A pnpm injected dependency (`"dependenciesMeta": { "@relate/contrib-web": { "injected": true } }`), a copy, or a published package builds. See `conformance-site/` for the injected form and `scripts/refresh-deps.mjs`, which refreshes the copies, since pnpm does not add new built files to one after install.

## Not measured

The cold-network cost of relate-wasm (about 6 MB) and the worker bundle (about 45 kB); the cost of clearing the cache on every build; the cost of each extra instance on a page.

## Develop

```sh
pnpm install
pnpm --filter @relate/contrib-observable build
pnpm test:observable             # results against the real relate-wasm, loaders, build, freshness, preview server
pnpm test:observable-browsers    # the adapter's behavior in Chromium, Firefox and WebKit
pnpm test:observable-conformance # the core's conformance scenarios over conformance-site/
pnpm test:observable-package     # packs adapter, core and relate-wasm; installs in a clean Framework project
pnpm test:observable-trace       # every requirement has a passing, tagged test
```
