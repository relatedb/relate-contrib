---
"@relate/contrib-web": patch
---

Open a stored graph read-only, as it is. `createClient({ inspect: { store: "app-notes" } })` opens a stored application or cache graph with the engine's read-only open, without seeding, migrating or writing the catalog; a write is refused with the engine's error, `client.info.readOnly` is `true`, and a store that does not exist fails with the new diagnostic `store-missing` (a held one with `store-locked`). See "Inspecting a stored graph" in the README.
