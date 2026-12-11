---
title: "Getting started with @relate/contrib-observable"
order: 1
---

## Use, in five steps

**1. Install** `@relate/contrib-observable`, `@relate/contrib-web` and `@relate/relate-wasm` beside Framework. The package depends only on `esbuild`.

**2. Add two loaders that place relate-wasm and the worker** (once per site):

```js
// docs/data/relate.wasm.js
import { engine } from "@relate/contrib-observable/loader";
await engine();
```

```js
// docs/data/relate-worker.js.js
import { worker } from "@relate/contrib-observable/loader";
await worker();
```

`worker()` bundles the core's worker and relate-wasm's script glue when the site builds, from the relate-wasm the site has installed, so the glue and the binary always match. Framework does not place either file by itself: a worker started with `new Worker(new URL(...))` is not published, and Relate's glue finds no binary.

**3. Declare each graph** that is shared or large as a source module and two loaders (a graph a cell holds as an object needs no loaders):

```js
// docs/lib/pantry.js: any module whose default export returns an ADR-002 document, or a promise of one
export default () => ({ version: 1, nodes: [/* ... */], links: [/* ... */] });
```

```js
// docs/data/pantry.graph.json.js
import { document } from "@relate/contrib-observable/loader";
import source from "../lib/pantry.js";
await document("pantry", source);
```

```js
// docs/data/pantry.descriptor.json.js
import { descriptor } from "@relate/contrib-observable/loader";
import source from "../lib/pantry.js";
await descriptor("pantry", source, { indexes: [{ label: "Page", property: "id" }] });
```

An invalid document, a malformed id or a source that throws stops the build and names the graph and the first problem. The descriptor carries a content revision, so a page restores a stored copy of the graph in the visitor's browser while the revision is unchanged.

**4. Clear Framework's loader cache before every build.** Framework runs a loader again only when its output is older than the loader script itself, and `observable build` reuses a cached output even then. An edit to a graph source, a content change a source reads, or a relate-wasm upgrade reaches the published files only after the cache folder is removed. Framework 1.13 has no `clean` command; its templates clear the folder with a script:

```json
{ "scripts": { "clean": "rm -rf docs/.observablehq/cache dist", "build": "npm run clean && observable build", "dev": "npm run clean && observable preview" } }
```

In the preview server, after it has started, a source edit takes effect only when a loader script is saved or the server is restarted after a clean.

**5. Open the graph in a cell** and query it:

````md
```js
import { open } from "@relate/contrib-observable";
const db = await open({
  engine: FileAttachment("data/relate.wasm"),
  worker: FileAttachment("data/relate-worker.js"),
  graph: { descriptor: FileAttachment("data/pantry.descriptor.json"), data: FileAttachment("data/pantry.graph.json") },
  // or: graph: { document: FileAttachment("data/pantry.graph.json"), indexes }
  // or: graph: { document: anObjectTheCellHolds, indexes }
  invalidation,
});
await db.ready;
```

```js
const rows = await db.cypher`MATCH (p:Page) WHERE p.words > ${minWords} RETURN p.title AS title ORDER BY title`;
display(Inputs.table(rows));
```
````

`open` takes file attachments, not URLs, because Framework finds a page's files by reading literal `FileAttachment("...")` calls. Its promise resolves as soon as the client exists, not when the graph is ready; `db.ready` resolves when it is, and rejects with the core's wording if the client reaches `failed`. `${}` values are bound parameters, never spliced into the statement. The rows are an array with `columns`, `columnTypes`, `stats` and `elapsedMs`; entities in a row are flattened (`d => d.p.age`) and read as text in a table; `db.graph(rows.result)` gives `{ nodes, links }` for a force layout.

`db.client` is the core's client: `status`, `subscribe`, `run` (with a stop control) and the rest of its interface. A statement a visitor types should go through `db.client.run`, which has a timeout and can be stopped.
