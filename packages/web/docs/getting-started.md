---
title: "Getting started with @relate/contrib-web"
order: 1
---

## Install

```sh
pnpm add @relate/contrib-web @relate/relate-wasm
```

`@relate/relate-wasm` (the Relate database, built for browsers) is a required peer dependency, not bundled. The package has no other runtime dependency.

## Use

```js
import engineUrl from "@relate/relate-wasm/relate_bg.wasm?url"; // the bundler places the binary
import { createSiteClient, attachView } from "@relate/contrib-web";

const client = createSiteClient({
  engineUrl,                                     // where the relate-wasm binary is served from
  graph: { descriptor: "/graph/descriptor.json" }, // or { document } for a graph given as data
  navigation: "client-routing",                  // or "multi-page"
});

// Components subscribe; there is no retry code. The listener hears the status, the generation and the rows.
client.subscribe("MATCH (p:Page) RETURN count(p) AS pages", null, ({ status, rows }) => {
  if (rows) show(rows[0].pages); else showPlaceholder(status);
});

// Data that belongs to one page view: added on arrival, dropped on departure, added again after a replacement.
const view = attachView(client, { version: 1, nodes: [{ id: "note", labels: ["Note"] }], links: [] });
// ...on leaving the page:
await view.detach();

// A statement typed by a visitor has a timeout and a stop control.
const run = client.run(statementFromTheBox);
stopButton.onclick = () => run.stop();
```

A page's first render must not depend on the instance, and navigation must work without it. Results are the
Relate's JSON envelope, unaltered (`columns`, `rows`, `stats`, `error`, ...); a Relate error arrives in
`error`, it does not throw.
