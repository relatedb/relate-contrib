# @relate/contrib-web

## 0.1.6

### Patch Changes

- 2ec8d79: Supports engine 1.5.0.

## 0.1.5

### Patch Changes

- d559466: A page can observe a client: a `statement` event for each statement the worker runs (with its engine time, counters, whether it wrote, and why it ran), `client.revision` with a `revision` event that rises on every write, and `client.info` (name, kind, read-only flag and engine version). Nothing changes for a client that does not use them. ADR-001, amendment of 2026-11-27.
- 76499f8: Add a low-priority lane for statements: `query` and `run` accept `priority: "low"`, which holds the statement until the page has nothing else in flight or waiting (ADR-001 amendment 2026-11-28). The `statement` event gains a `priority` field.
- abb5621: Open a stored graph read-only, as it is. `createClient({ inspect: { store: "app-notes" } })` opens a stored application or cache graph with the engine's read-only open, without seeding, migrating or writing the catalog; a write is refused with the engine's error, `client.info.readOnly` is `true`, and a store that does not exist fails with the new diagnostic `store-missing` (a held one with `store-locked`). See "Inspecting a stored graph" in the README.

## 0.1.4

### Patch Changes

- f1355d7: Supports engine 1.4.0.

## 0.1.3

### Patch Changes

- a8b8052: Supports engine 1.3.0; engine 1.2.0 is no longer supported (its trap classifier and empty-WAL-segment bug are fixed in 1.3.0).

## 0.1.2

### Patch Changes

- Published by the corrected release workflow, which builds the package before packing it. 0.1.1 of the core was published without its build output; this version replaces it. No change to the package.

## 0.1.1

### Patch Changes

- First release through the automated release workflow, with provenance. No change to the package.
