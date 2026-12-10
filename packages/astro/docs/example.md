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
