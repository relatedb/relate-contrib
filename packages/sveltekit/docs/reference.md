---
title: "@relate/contrib-sveltekit reference"
order: 2
---

## Overview

Implements [ADR-007](https://github.com/relatedb/relate-contrib/blob/main/design/adr/ADR-007-sveltekit-adapter.md). Needs SvelteKit 3, Svelte 5, `@relate/contrib-web` and `@relate/relate-wasm` (all peer dependencies). The static and Node adapters are supported; edge and serverless adapters, SvelteKit 2 and hash routing are not.

Two entries:

- `@relate/contrib-sveltekit/server`: plain TypeScript for server code: `createGraphRoute(graphs)` and `catalog(graphs)`.
- `@relate/contrib-sveltekit`: Svelte source your build compiles (`.svelte` components and `.svelte.js` rune modules): `RelateProvider`, `GraphData`, `useGraph`, `useQuery`, `graph`.

There is no Vite plugin and no change to your build configuration.

## Inline graphs

```svelte
<script>
  import { GraphData } from "@relate/contrib-sveltekit";
  const document = { version: 1, nodes: [/* ... */], links: [] };
</script>
<GraphData id="recipe" {document} page="/recipes/soup" config={{ indexes: [{ label: "Step", property: "id" }] }} />
```

`GraphData` validates the document at render time and writes it into the page as an escaped `<script type="application/json" data-relate-graph>` element: no descriptor, no revision, no stored copy, no request. `page` names the page in error messages; a render fails for an invalid document or `config`, an id used twice in one render and an id that is also registered. The document is in the page twice (the element, and your component's code or the page's data), so register a graph instead when it is large; the size at which that pays is unmeasured.

## Lifetimes

A **visit** graph is created once and never destroyed by navigation. A registered **page** graph is shared by the components that use it and destroyed one task after the last one is removed, which keeps it across two consecutive pages that use it (SvelteKit removes the old page's components before the new page's appear). An **inline** graph is found by id among the page's inline elements and ends by the same rule. Everything counts in the browser only: `onMount` and `$effect` do not run on the server and `onDestroy` does, so nothing here uses `onDestroy`, and no module state is written on the server.

The helpers pass the core's client, status and events through unaltered: recovery from a crash or a timeout, the three-attempts rule and the failure wording are the core's.

## Notes

- Svelte source and the site's build: the package ships `.svelte` and `.svelte.js` files with `svelte` and `default` export conditions, so the site's build compiles them. Rune modules are plain `.svelte.js` (a `.svelte.ts` module in a package makes `vite dev` fail in dependency optimization).
- Workspace sites: a site that links these packages from a workspace needs `server.fs.allow` to include the repository root in `vite dev`; an installed package does not.
- The relate-wasm binary appears two or three times in a build's output (the build's own copies, 6.25 MB each); only one is requested. Unmeasured costs: the second evaluation of every source at build time, the inline document's second copy, cold-network cost.
- Test hooks: the `navigation` and `descriptor` options of the helpers override the profile and the descriptor location and change nothing else.

## Develop

```sh
pnpm install
pnpm --filter @relate/contrib-sveltekit build
pnpm test:sveltekit              # route builder, registry, inline lookup, build failures, development server
pnpm test:sveltekit-browsers     # lifetimes, inline graphs, direct lookup, hydration, on-demand rendering
pnpm test:sveltekit-conformance  # the core's conformance scenarios over conformance-site/ (both profiles, both outputs)
pnpm test:sveltekit-package      # packs adapter, core and relate-wasm; installs in a clean SvelteKit 3 project
pnpm test:sveltekit-trace        # every requirement has a passing, tagged test
```
