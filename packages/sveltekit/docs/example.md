```ts
// src/routes/relate/[id]/[file]/+server.ts
import { createGraphRoute } from "@relate/contrib-sveltekit/server";
import { graphs } from "#lib/graphs.ts";
export const prerender = true;
export const { GET, entries } = createGraphRoute(graphs);
```

```svelte
<script>
  import { useQuery } from "@relate/contrib-sveltekit";
  const pages = useQuery("pantry", "MATCH (p:Page) RETURN count(p) AS n");
</script>
<p>{pages.rows ? pages.rows[0].n : "…"} pages ({pages.status})</p>
```
