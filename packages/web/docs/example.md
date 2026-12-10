```js
import engineUrl from "@relate/relate-wasm/relate_bg.wasm?url"; // the bundler places the binary
import { createSiteClient } from "@relate/contrib-web";

const client = createSiteClient({
  engineUrl,
  graph: { descriptor: "/graph/descriptor.json" },
  navigation: "client-routing", // or "multi-page"
});

// Components subscribe; there is no retry code.
client.subscribe("MATCH (p:Page) RETURN count(p) AS pages", null, ({ status, rows }) => {
  if (rows) show(rows[0].pages); else showPlaceholder(status);
});
```
