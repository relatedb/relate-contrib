# Research: Open a Stored Graph Read-Only

Measured with `tests/inspect/browser/engine-readonly.spec.ts` against `@relate/relate-wasm` 1.4.0 in Chromium, Firefox and WebKit (one run each, one machine; the three agree).

## R1. The engine's read-only open

- **Decision**: use `RelateDb.open("opfs://<store>", true)`.
- **Measured**: on a filled store it opens, answers reads, and answers a write with an error in the envelope (`semantic error: WriteOnReadOnlyAccessDatabase: No write operations are allowed on this database…`) and empty `stats`, so the `statement` event reports `write` false and `error` set. No exception.
- **Alternatives**: open writable and refuse writes in the core (rejected: the core cannot see inside a statement, so a refusal by text would be a guess; the engine's own mode is exact).

## R2. A store that does not exist

- **Measured**: the read-only open rejects with `storage error: read-only open requires an existing WAL` **and leaves an empty directory `relate/<store>` behind**, in all three browsers. The directory would then show in `listGraphs` as an unregistered store.
- **Decision**: the worker lists the store directories first (the catalog module's `listStoreDirectories`, which opens nothing) and fails `store-missing` without opening when the name is absent. A directory that exists but is empty or has no log answers the same engine error; that error also maps to `store-missing`.
- **Alternatives**: remove the stray directory after a failed open (rejected: removal can fail while a handle lingers, and it would delete a directory this client did not create if a race made it exist).
- **Upstream**: a read-only open that creates a directory is worth reporting to the engine's maintainers.

## R3. Who may hold a store

- **Measured**: every combination is refused with `storage locked: opfs://<store>`: a read-only open while a writable holder has it, a read-only open while a read-only holder has it, and a writable open while a read-only holder has it. After the holder frees it, a writable open succeeds.
- **Decision**: the bounded retry of ADR-001 and `whenLocked` apply as for application mode. Two inspectors of one store conflict; the documentation says so. `whenLocked: "memory"` of the amendment has no meaning (there is no stand-in graph), so the option is `"wait"` (default) or `"fail"`.
- **Alternatives**: opening a copy so that readers do not conflict (rejected: the engine offers no copy, and a copy of a live store would be stale).

## R4. The catalog

- **Decision**: an inspect client never opens the catalog. Its answer would not change what it does (FR-005 opens a store in any state), so reading it would only add a lock and a way to fail. `client.info.kind` follows the store's name prefix (`app-` application, `rel-` cache); the entry's state and version come from `listGraphs`, which a tool can call beside the client.
- **Alternatives**: read the entry and report it in `info` (rejected for now: `info` is a stable shape from spec 011, and the entry is one call away).

## R5. Failure handling

- `store-missing` and `store-locked` are answers a repeat cannot change, so they join the final reasons (not counted, not retried), as `store-unmarked` and the other lifecycle failures do. A locked store with `whenLocked: "wait"` never fails; it waits (a one-second poll, as application mode does).
- `unavailable` (no origin-private storage) fails at once. Any other open error is `store-unreadable`.
