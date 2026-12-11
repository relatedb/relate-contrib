---
title: "Getting started with @relate/contrib-nextjs"
order: 1
---

## Use, in five steps

1. **Wrap the configuration.** It makes the base path and the navigation profile (`"client-routing"` by default, or `"multi-page"`) known to client code and changes nothing else.

   ```js
   // next.config.mjs
   import { withRelate } from "@relate/contrib-nextjs";
   export default withRelate({ /* your config */ }, { navigation: "client-routing" });
   ```

2. **Declare the graphs.** A name maps to a source that returns a graph document (ADR-002), with optional indexes and a lifetime: `"page"` (default) or `"visit"`.

   ```ts
   // lib/graphs.ts
   import type { Graphs } from "@relate/contrib-nextjs/server";
   export const graphs = {
     site: { source: async () => buildSiteGraph(), lifetime: "visit", indexes: [{ label: "Page", property: "id" }] },
   } satisfies Graphs;
   ```

3. **Add the route file.** The two `export const` lines are literal because Next reads route settings from the file's text.

   ```ts
   // app/relate/[id]/[file]/route.ts
   import { createGraphRoute } from "@relate/contrib-nextjs/server";
   import { graphs } from "../../../../lib/graphs";
   export const dynamic = "force-static";
   export const dynamicParams = false;
   export const { GET, generateStaticParams } = createGraphRoute(graphs);
   ```

   With `cacheComponents: true`, Next refuses `dynamic` and `dynamicParams`; leave those two lines out.

4. **Add the provider** to the root layout. The layout is a server component and passes the catalog as props; the relate-wasm binary's URL is the site's to give.

   ```tsx
   // app/layout.tsx (server)            // app/providers.tsx ("use client")
   <Providers catalog={catalog(graphs)}>  <RelateProvider catalog={catalog} engineUrl={new URL("@relate/relate-wasm/relate_bg.wasm", import.meta.url)}>
   ```

   The root layout must call `catalog()`: `GraphData` uses the names it records to refuse an inline graph named like a registered one.

5. **Query from a component.**

   ```tsx
   "use client";
   import { useQuery } from "@relate/contrib-nextjs/client";
   const { status, rows } = useQuery("site", "MATCH (n:Page) RETURN count(n) AS c");
   ```
