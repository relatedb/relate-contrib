---
title: "Getting started with @relate/contrib-phaser"
order: 1
---

## Example

```js
import { Bridge, ReplyCache } from "@relate/contrib-phaser";

// `client` comes from createClient(...) in @relate/contrib-web
const cache = new ReplyCache({
  client,
  initial: { cells: {} },
  load: async (bridge) => {
    const rows = await bridge.enqueue("MATCH (c:Cell) RETURN c.id AS id");
    return (state) => {
      state.cells = Object.fromEntries(rows.map((r) => [r.id, true]));
    };
  },
});
await cache.start();

const result = await cache.act("add", {
  optimistic: (state) => {
    state.cells.z = true;
    return () => delete state.cells.z;
  },
  run: async (commit, bridge) => {
    await bridge.enqueue("CREATE (:Cell {id: 'z'})");
  },
});
// result is { ok: true }, or { ok: false, error } after the optimistic change was rolled back
```

In a scene, read `cache.state` in `update` and redraw when `cache.version` changed (`versionWatch(cache)`, or `watchCache(scene, cache, redraw)` for a scene with nothing to order around the redraw).
