---
title: "Getting started with @relate/contrib-astro"
order: 1
---

## Install

Peer dependencies: `astro` (7.x), `@relate/contrib-web` and `@relate/relate-wasm`. Static output only.

```js
// astro.config.mjs
import relate from "@relate/contrib-astro";
export default defineConfig({
  integrations: [
    relate({
      navigation: "client-routing", // "multi-page" (default) if the site has no ClientRouter
      graphs: {
        site: { source: "./src/site-graph.ts", lifetime: "visit", indexes: [{ label: "Page", property: "id" }] },
        pantry: { source: "./src/data/pantry.json" }, // lifetime "page" by default
      },
    }),
  ],
});
```

## Two ways to declare a graph

**Registered** (a file): `source` is a module whose default export returns an ADR-002 graph document (it may use
`astro:content`), or a `.json` file. The build validates it and publishes `/_relate/<name>/descriptor.json` and
`/_relate/<name>/graph.<revision>.json` (under Astro's `base`); the revision is 12 hex digits of a hash of the
canonical document, so content changes invalidate stored copies. A failing source fails the build with the path of the
first problem; in `astro dev` the server keeps running, prints the error and answers that graph's files with `500`.

**Inline** (in a page): a component writes a small graph into the page, with no extra request, descriptor or stored copy.

```astro
---
import GraphData from "@relate/contrib-astro/graph-data";
const entry = await getEntry("recipes", Astro.params.slug);
---
<GraphData id="recipe" document={graphOf(entry)} config={{ indexes: [{ label: "Step", property: "id" }] }} />
```

The build fails for an invalid document or `config`, a duplicate `id` on a page, or an `id` that is also registered.
