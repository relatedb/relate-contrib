---
title: "@relate/contrib-astro reference"
order: 2
---

## Overview

Astro integration for [`@relate/contrib-web`](https://www.npmjs.com/package/@relate/contrib-web): it puts the embedded
graph database into an Astro 7 static site. It serves graphs built from the site's content, carries small graphs inside
pages, and ties each page's graph clients to the router's arrival and departure. Instances, faults, loading and
navigation profiles are the core's; this package only wires them into Astro. Decisions: `design/adr/ADR-004-astro-adapter.md`.

## In the browser

```ts
import { onPage, graph } from "@relate/contrib-astro/client";

onPage(
  (page) => {
    const client = page.graph("recipe"); // an inline graph of this page first, then a registered one
    const off = client.subscribe("MATCH (s:Step) RETURN count(s) AS c", null, (u) => show(u));
    return () => off(); // runs before the page is swapped out and when it is hidden
  },
  { selector: "[data-recipe]" }, // optional: only on pages where this matches
);

const site = graph("site"); // visit-lifetime registered graphs only, for code that lives across pages
```

- `onPage` runs the setup once on the first page (with or without the router) and on each later page the router brings
  in where the selector matches (default: every page). A bundled script runs once per document, so a script that serves
  only some pages must pass a selector.
- **Lifetimes.** `"page"` (default): the client is the core's `createClient`, with the stored copy used when there is a
  descriptor, and is destroyed when the page is left. `"visit"`: shared by pages; under `client-routing` it is one client
  for the whole visit. Inline graphs are always `"page"`. Asking twice for one name on a page returns one client.
- Status, generation, events, `failed` and `retry()` are the core's, unaltered.
- `options.navigation` and `options.descriptor` (second argument of both lookups) are testing aids that change only the
  profile or the descriptor URL passed to the core.
- In development the client warns when `navigation` disagrees with the presence of `ClientRouter`.

### For wrappers in UI frameworks

A hook or composable that wraps `graph()` or `onPage` must render a placeholder first and read the client only after
mount: a first render that reads the instance mismatches the server output once the instance outlives the page
(SPIKE-003). Nothing in a page's first render may depend on the graph, and navigation links must work without it.

## Tested

Astro 7.4.5, static output, on Chromium, Firefox and WebKit (desktop), against the core's conformance scenarios under both
profiles. Other Astro versions, server output and mobile browsers are not tested. See `specs/002-astro-adapter/`.

```sh
pnpm test:astro               # unit and build tests
pnpm test:astro-browsers      # lifecycle, store, inline graphs, profile check, direct lookup (3 browsers)
pnpm test:astro-conformance   # the core's conformance runner over packages/astro/conformance-site, both profiles
pnpm test:astro-package       # the packed adapter and core in a clean Astro project
pnpm test:astro-trace         # every requirement and success criterion has a passing, tagged test
```
