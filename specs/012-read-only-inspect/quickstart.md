# Quickstart: inspect a stored graph

1. Fill an application store: create a client with `application: { name: "notes", version: 1, seed }`, wait for `ready`, write a node, `destroy()` it (this releases the store).
2. Inspect it: `createClient({ engineUrl, navigation: "client-routing", inspect: { store: "app-notes" } })`, wait for `ready`.
3. `await client.query("MATCH (n) RETURN count(n) AS c")` returns the stored count; `client.info` is `{ name: "app-notes", kind: "application", readOnly: true, engine }`.
4. `await client.query("CREATE (:X)")` resolves with `error` set and the count is unchanged.
5. `listGraphs()` shows the same entry as before, with the same `updatedAt`.
6. Inspect `app-nothing`: the client fails with `store-missing`, and `listGraphs()` shows no new store.

Run: `pnpm --filter @relate/contrib-web test:inspect` (unit) and `test:inspect-browsers` (three browsers).
