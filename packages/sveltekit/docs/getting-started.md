---
title: "Getting started with @relate/contrib-sveltekit"
order: 1
---

## Use, in five steps

**1. Declare your registered graphs** in a module of your own (any path; `#lib/graphs.ts` here, through `package.json` `imports`, since SvelteKit 3 removed `$lib`):

```ts
// src/lib/graphs.ts
export const graphs = {
  pantry: { source: () => ({ version: 1, nodes: [/* ... */], links: [/* ... */] }), indexes: [{ label: "Page", property: "id" }], lifetime: "visit" },
};
```

A `source` returns an ADR-002 document (or a promise of one). `lifetime` is `"page"` (default) or `"visit"`.

**2. Add the route file** that publishes them. `export const prerender = true` stays a literal line:

```ts
// src/routes/relate/[id]/[file]/+server.ts
import { createGraphRoute } from "@relate/contrib-sveltekit/server";
import { graphs } from "#lib/graphs.ts";
export const prerender = true;
export const { GET, entries } = createGraphRoute(graphs);
```

At build time each graph gets `relate/<id>/descriptor.json` and `relate/<id>/graph.<revision>.json` (the revision is a hash of the canonical document). A document that breaks the data format, a malformed or duplicate id, or a source that returns different content when called twice stops the build and names the graph and the first problem. The route works with `adapter-static` and `adapter-node` and under a base path (the builder reads the base from the request).

**3. Return the catalog from a server-only layout load** (the sources then never reach the browser bundle):

```ts
// src/routes/+layout.server.ts
import { catalog } from "@relate/contrib-sveltekit/server";
import { graphs } from "#lib/graphs.ts";
export const load = () => ({ catalog: catalog(graphs) });
```

**4. Place the provider in the root layout**, with the relate-wasm binary's URL from your own `?url` import:

```svelte
<script>
  import engineUrl from "@relate/relate-wasm/relate_bg.wasm?url";
  import { RelateProvider } from "@relate/contrib-sveltekit";
  let { data, children } = $props();
</script>
<RelateProvider catalog={data.catalog} {engineUrl}>{@render children()}</RelateProvider>
```

`navigation` is `"client-routing"` by default; pass `"multi-page"` for a site where every navigation loads a document (put `data-sveltekit-reload` on the body).

**5. Ask for a graph in a component**, and show a placeholder until it answers:

```svelte
<script>
  import { useQuery } from "@relate/contrib-sveltekit";
  const pages = useQuery("pantry", "MATCH (p:Page) RETURN count(p) AS n");
</script>
<p>{pages.rows ? pages.rows[0].n : "…"} pages ({pages.status})</p>
```

`useQuery(id, statement, params?)` returns reactive `status` (`"idle"` until the component has mounted, then the core's), `rows`, `error` and `generation`. `useGraph(id)` returns `{ client }`, the core's client, `null` on the server and until mounted. Arguments may be functions (`useQuery(() => id, () => statement)`) to follow reactive values. `graph(id)` returns the client of a visit-lifetime graph for code outside components and throws for page-lifetime and inline graphs and unknown ids, naming them.
