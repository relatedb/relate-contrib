# @relate/contrib-web

The name follows the `@relate` namespace; see `design/notes/2026-11-08-relate-contrib-rename.md`.

Hosts a small embedded graph database (the engine's browser build, `@relate/relate-wasm`) in a web page. The database runs in a
dedicated worker behind a client, so loading and querying never block the page. A crash, a timeout or a
failed load is contained: the worker is replaced, subscriptions re-run, and after three failed attempts the
client reports `failed` and the page keeps working. The package is framework-agnostic; a framework adapter
only wires it into that framework's build and rendering.

Decisions behind it: `design/adr/ADR-001` (worker hosting, two navigation profiles), `ADR-002` (the graph data
format), `ADR-003` (the graph descriptor). The specification and plan are in `specs/001-core-package/`.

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
  engineUrl,                                     // where the engine's binary is served from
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
engine's JSON envelope, unaltered (`columns`, `rows`, `stats`, `error`, ...); an engine error arrives in
`error`, it does not throw.

## Navigation profiles

| `navigation` | Profile | Instance | Store |
|---|---|---|---|
| `client-routing` | persistent | one for the visit, held in module state | off unless `store: true` |
| `multi-page` | per-page | one per page, started by that page | on when the graph has a descriptor |

`createSiteClient` returns the visit's one client under `client-routing` and a new client per call under
`multi-page`. `createClient` always makes a new, independent client (a page may have several).

## Graph data

- **Data document** (`graph-data.schema.json`): `{ version: 1, nodes: [{ id, labels?, properties? }], links: [{ source, target, type, properties? }] }`.
  Properties live only under `properties`. Validate in a build step with `import { validate } from "@relate/contrib-web/validate"`.
- **Descriptor** (`graph-descriptor.schema.json`): `{ version: 1, id, revision, data: { url, nodes, links }, indexes? }`, served beside the
  data. With a descriptor, a store can be restored without fetching the data when the `revision` has not
  changed (the cache's record is its entry in the catalog, below). Without one there is no store and no revision.

## Failure

`client.status` is `loading`, `ready`, `recovering` or `failed`. In `failed`, `client.diagnostic` says why,
`client.failureMessage()` gives wording that suggests reporting an issue (at `issueUrl` if you set it; nothing is
sent by the package), and `client.retry()` starts again.

## Application graphs

A graph the visitor writes (an admin tool's records, a notes editor, a game save) is an *application graph*: one
named, durable graph in the browser, seeded once and carried forward by migrations. It is a different mode of
`createClient`, with its own store (`app-<name>`). Decided in ADR-009; the record of what the store holds is a catalog
entry (ADR-010, below); the tests are in `tests/application/` and `tests/catalog/`.

```ts
import { createClient, inRanges } from "@relate/contrib-web";

const client = createClient({
  engineUrl,
  navigation: "client-routing",              // or "multi-page"; application mode does not depend on it
  application: {
    name: "notes",                           // [A-Za-z0-9_-]{1,60}; two applications on one origin must not share a name
    version: 2,                              // the schema version this code expects; a positive integer
    seed: seedDocumentOrDescriptorOrUrl,     // loaded once, on first run, never over stored data
    indexes: [{ label: "Note", property: "title" }],   // for a plain-document seed; created on first run only
    migrations: {                            // target version -> ordered steps; keys are 2..version, consecutive
      2: [
        inRanges({
          label: "Note", property: "n", step: 500,
          statement: "MATCH (x:Note) WHERE x.n >= $from AND x.n < $to AND x.slug IS NULL SET x.slug = toLower(x.title)",
        }),
      ],
    },
    // onUnavailable: "memory" | "fail"   (default "memory")  no browser store
    // onError:       "fail" | "memory"   (default "fail")    the store could not be opened
    // whenLocked:    "wait" | "memory"   (default "wait")    another tab holds the store
  },
});
```

Options are checked when the client is created; a bad name, version, migration key or step throws and starts
nothing. Query results are the engine's envelope, unaltered.

**What the store holds.** The graph holds only your data: no bookkeeping node, so a count of all nodes is the seed's plus
the visitor's. The core records the application's schema version and state in its entry in the catalog (see *The
catalog*), written before data changes and confirmed after, so an interrupted first run, migration, import or reset is
recognised on the next open.

**Failures.** The client is `failed` with `client.diagnostic.reason` one of these, and the stored data is left as it is:

| Reason | Meaning |
|---|---|
| `store-unmarked` | data with no catalog entry (not created by this application, or its entry was removed); a node labelled `_RelateApplication`, the record an earlier form kept in the graph, is named in the message |
| `store-newer` | written by a newer version than this code, or the catalog is of a newer format |
| `import-interrupted` | an import did not finish |
| `store-lost` | the entry says the store was filled and it is empty: its data is gone |
| `store-unreadable` | the store could not be opened, or the catalog does not parse, or this application's entry is malformed; for a catalog, see `resetCatalog()` |
| `unavailable` | no browser store (or no Web Locks) and `onUnavailable: "fail"` |
| `migration-failed` | a step failed or a version has no migration; the message names the version, and the store is at the last completed version |

None of them is retried automatically. `client.resetApplication()` discards the stored data and seeds again; it is
the only call that does (besides the recovery of a first run or reset that never finished). Offer an export before it.
A catalog that does not parse, or is of a newer format, is never written over, so `resetApplication()` cannot recover
from it either: use `resetCatalog()` for a catalog that does not parse (see below). An application whose seed had no
nodes records that, and its empty store is valid; it cannot notice that the records the visitor added are gone.

**Storage.** `client.storage` is `{ kind, reason?, persisted }` and `client.on("storage", fn)` hears changes.
`durable`: writes reach the store. `waiting` with reason `locked`: another tab holds the store; the client stays
`loading`, retries every second and keeps queries pending (before the first report `kind` is `waiting` with no reason:
nothing has been opened yet). `memory` with reason `unavailable`, `locked` or `error`: the data is not stored; a
client in memory never becomes durable. `persisted` is the browser's `navigator.storage.persisted()` or `null`.
The core never asks for persistent storage: call `client.requestPersistence()` from a user action (Chromium and
WebKit refused it, and Firefox shows a prompt that can leave the promise pending in the tests' browsers). `client.storageEstimate()`
returns `{ usage, quota }`. A page ends its worker on `pagehide`, so the next page of a multi-page site finds the store free.

**Export and import.** `await client.exportApplication({ allowLoss })` returns `{ envelope, losses }`; the envelope is
`{ format: "relate-application-export", version: 1, application: { name, version }, document }` with the graph data
format's document, sorted so that export, import and export agree. The format cannot carry everything the engine
stores, so the report counts, by kind: `integer-beyond-2^53` (written as the nearest number), `whole-number-float`
(written as an integer), `date` and `duration` (written as text), `point` and `empty-list` (left out) and
`node-without-string-id` (the node and its relationships are left out; `droppedLinks` counts them). Without
`allowLoss: true` the call rejects with a `GraphError` of reason `export-loss` that carries the report. `await
client.importApplication(envelope)` rejects an envelope for another name or a newer version, validates the whole
document, then marks the store `importing`, resets it, loads the document, marks it `ready` and migrates. It does not
export first, and the core never calls it. A page stopped between the reset and the load leaves `importing`, so the next
open fails `import-interrupted` and never seeds over the emptied store.

**The rule for migrations.** The core cannot make a migration atomic: a statement over many nodes can be partly applied
if the worker is stopped. Write each step bounded, each safe to run again (a `WHERE` that skips what is done), and rely
on the core to record the version after each version's last step. `inRanges` runs your statement over windows
`[$from, $to)` of a numeric property; the statement must carry its own filter. A failing step leaves the store at the last
completed version and the next load resumes there. Every version from the stored one up to the application's needs an
entry: a missing one fails with `migration-failed` naming the version, and the version is not advanced. The core keeps
nothing in the graph, so a statement that reaches every node, such as `MATCH (n) SET …`, is valid as it stands.

**A content graph and an application graph on one page** use two clients, each with its own worker and store; no
statement spans them.

## The catalog

The core keeps one record per persisted graph, content caches and application graphs alike, in one file,
`relate-web/catalog.json`, beside the engine's `relate/` directory (ADR-010). Every read and write takes the Web Lock
`relate-web:catalog` (shared to read, exclusive to write), so several tabs lose no update. A browser with the file storage
but no Web Locks counts as having no storage. An entry has a `kind` (`application` or `cache`), a `name`, a `state`
(`ready`, or `seeding`, `migrating`, `importing`, `resetting`, `loading` or `removing` for an operation started and not yet
confirmed), `updatedAt`, and, for an application, `version` and `seeded`, or, for a cache, `revision`. A cache restores only
from a `ready` entry at the descriptor's revision over a store with all its nodes; anything else rebuilds, and a catalog that
cannot be used never fails the page: the cache is loaded in memory, leaving the durable store and the catalog as they were. The core removes only a stale cache's contents and a
leftover `relate-web/<id>.json`; it never removes an application graph.

Three calls are exported. None opens a store, and each needs the origin-private storage and Web Locks (`CatalogError` with
reason `unavailable` otherwise).

```ts
import { listGraphs, removeGraph, resetCatalog } from "@relate/contrib-web";

const { catalog, items } = await listGraphs({ sizes: true });
// catalog: "ok" | "missing" | "unreadable" | "newer"
// each item: { store, kind?, name?, state?, version? | revision?, registered, present, status, size?, modified? }
// status: "ok" | "unregistered" (a directory with no entry) | "missing" (an entry with no directory)

await removeGraph("app-notes", { kind: "application" });  // discards the visitor's data: say so
await resetCatalog();                                       // deletes the file; no store is touched
```

`listGraphs` works while another tab holds a store; sizes and modification times cost a file read per slot file, so ask for
them only when needed (about 6 ms per store in Chromium, 20 ms in Firefox and WebKit, in the spike's runs). `removeGraph`
refuses a name that is not an `app-<name>` or `rel-<id>` store (`not-a-store`), a `kind` that disagrees with the store's name or is
missing (`kind-mismatch`: removing an application graph always takes an explicit `application`), and a store another tab holds (`locked`, with its entry left as its holder wrote it). Removing a
graph the catalog does not know (`unregistered`) needs only its name and kind. Two removals of one store never overlap, in one tab or several. `resetCatalog()` is the way out of a catalog that
does not parse; afterwards a store with data and no entry fails `store-unmarked` until you import an export or call
`resetApplication()`.

**What a clear looks like to a page.** Clearing a site's storage, or the browser evicting it, removes the stores and the
catalog together, and the browser gives no signal. A page that starts cold then sees no entry and no data, the same as a first
visit, and applies the seed. A client that already held a store sees a storage error instead. An application that cannot
afford silent loss needs a copy outside the origin (an export, a server record).

**Not measured:** power loss and system crashes, Firefox and WebKit beyond the sizes in `reports/`, a write that
exceeds the browser's quota, the time to migrate a large store, and the cause of the occasional write stalls seen in
SPIKE-008. The figures in ADR-009 §6 are single runs on one machine.

## Inspecting a stored graph

`inspect` opens a graph the browser has stored, as it is, and reads it. Use it for an export tool, an admin viewer, a debugging page, or an embed that must not change the data. It takes the place of `graph` and `application`; give exactly one of the three.

```ts
const client = createClient({
  engineUrl,
  navigation: "client-routing",
  inspect: { store: "app-notes" }, // a name as listGraphs() gives it: app-<name> or rel-<id>
});
await client.query("MATCH (n) RETURN count(n) AS c");
client.info; // { name: "app-notes", kind: "application", readOnly: true, engine: "1.6.0" }
```

The client opens the store with the engine's read-only open. It does not seed, migrate or reset anything, and it does not read or write the catalog, so the store and its catalog entry are the same afterwards. It opens a store in any state, including one the owning application would refuse: a newer version, an interrupted seed or import, or no catalog entry. What the catalog says about a store (its state and version) is `listGraphs()`, called beside the client.

- **Writes are refused.** A write through `query` or `run` resolves with the engine's error in `error`; nothing is thrown and nothing changes. `addScoped`, `dropScope`, `resetApplication` and `importApplication` reject with a read-only error, and `exportApplication` rejects because it is for application clients. `subscribe`, the `statement` event and `client.revision` (which stays at 0) work as for any client.
- **Failures** are diagnostics, and none is retried: `store-missing` (no stored graph has that name; nothing is created), `store-locked` (see below), `unavailable` (the browser offers no storage) and `store-unreadable`.
- **One holder at a time.** The engine allows one holder of a store, a read-only holder included. While another tab holds it, the client retries for a few seconds and then, with `whenLocked: "wait"` (the default), keeps waiting and reports `client.storage` as `{ kind: "waiting", reason: "locked" }`. With `whenLocked: "fail"` it fails with `store-locked` instead. In the other direction, an inspect client makes the owning application wait, so release it with `destroy()` when the tool is done. The client lets go of the store when the page is hidden. Reading a store while its owner is using it is not offered.

## Background statements

The worker runs one statement at a time, and the engine cannot interrupt one that is running. A page that prefetches, indexes or exports in the background competes with its own interface. Mark such a statement as low priority:

```ts
await client.query("MATCH (n:Note) RETURN n ORDER BY n.title SKIP 0 LIMIT 500", null, { priority: "low" });
const run = client.run(statement, null, { priority: "low" });
```

A low statement is held by the client and sent to the worker only when no normal statement is in flight or waiting (a subscription's re-run, a scoped add and a call still waiting for the client to be ready all count as normal). Low statements go one at a time and keep their order. The default is `"normal"`, which behaves as before; any other value is rejected before anything is sent.

- **It is not preemption.** A statement already running cannot be stopped, so a normal statement that arrives during a low one waits for it. The lane limits the harm to statements still queued.
- **No aging.** While normal statements keep arriving, held low statements keep waiting.
- **Timeouts.** A `timeoutMs` (and the visitor timeout of `run`) counts from when the statement is sent, not while it waits. When it fires it replaces the instance, which discards a graph held in memory; a tool that must not disturb the page sends no timeout. `stop` on a held `run` removes it without replacing the instance.
- **Observing.** A low statement emits the `statement` event like any other, with `priority: "low"` (every statement carries `"normal"` or `"low"`), and moves `client.revision` if it writes. A worker replacement or `destroy` rejects held statements as it rejects pending ones.

## Bounds on a statement call

Two limits on a call have an explicit form. Both are optional; a page that uses neither sees no change.

```ts
const run = client.run(statement, null, { timeoutMs: null });   // no timeout, but stop() still works
await client.query(window, null, { priority: "low", maxWaitMs: 2000 });   // held at most 2 s
```

- **No timeout.** `timeoutMs: null` means none. `run` replaces an omitted `timeoutMs` with the visitor timeout (10 s by default), so `null` is how a tool keeps `stop()` and drops the timeout; for `query`, which has no timeout unless given, `null` is the same as omitting it. A number keeps its meaning, including `0`; any other value is rejected. The client's `visitorTimeoutMs` option is unchanged.
- **A bounded wait for the low lane.** `maxWaitMs` goes with `priority: "low"` (anything else is rejected). A low statement still held after that many milliseconds is sent as a normal statement arriving then would be: after what is already sent, before anything that arrives later. The bound counts from when the statement is held, so a statement waiting for the client to be ready spends none of it. The default stays unbounded.
- **What promotion does not do.** A promoted statement cannot interrupt one already running, so it still waits for that one. Promotion is per statement: other held low statements stay held until their own bound, so a statement with a short bound can run before an earlier one with none. The `statement` event keeps `priority: "low"`. A stop, a worker replacement or `destroy` clears the bound.
- **A bound is bounded delay, not no delay.** With continuous normal traffic, a promoted statement still delays the statements behind it by its whole duration.

## Telling statements apart

A tool that sends its own statements and also observes a client (a console, a profiler, a devtools panel) can attribute statements, relate a result to the graph, and tell why a statement was lost. All of it is optional, and a page that uses none of it sees no change.

```ts
const run = client.run(statement, null, { label: "devtools" });
run.id;                              // known at once
const result = await run.result;     // { ...the engine's envelope, id, revision, generation }
client.on("statement", (e) => {
  if (e.label === "devtools") return; // e.id, e.label, e.revision, e.generation on every statement
});
```

- **A label and an id.** `query` and `run` accept `label`, a string of your choice. Every statement the client sends gets an `id`, a string unique within the client, including its own statements and subscription re-runs (their label is `null`). The `statement` event carries `id` and `label`; the result of `query` and `run` carries the same `id`, and `run` returns it at once.
- **The revision a result was produced at.** The result and the `statement` event carry `revision` and `generation`: the graph state after that statement, taken in the order the worker ran the statements. A read reports the revision it read; a write reports the revision including itself. Reading `client.revision` after the reply may already include a later write. A field the engine's envelope already uses is never overwritten.
- **The cause of a lost statement.** When the client replaces the worker, each statement it rejects with reason `lost` carries a `cause`: `"stopped"` (a `stop()` on a running statement), `"timeout"`, `"trap"` or `"worker-error"`, the same values as the `replaced` event. A `lost` that is not a replacement (the client destroyed, reset or restored) has no cause. The statement that was stopped or timed out keeps its own reason.

A stop still replaces the worker, so the other statements in flight are rejected; the cause lets a caller tell why and retry what it can. Re-sending pending reads is not done.

## Observing a client

A page, a test or a tool can see what a client does and what it is. Nothing here costs anything until it is used, and nothing changes for a client that does not use it.

```ts
client.on("statement", (s) => console.log(s.origin, s.write, s.ms, s.statement));
client.on("revision", ({ revision, generation }) => refresh());
client.info; // { name: "app-notes", kind: "application", readOnly: false, engine: "1.6.0" }, or null before the client is ready
```

**The `statement` event** fires once for each statement the worker runs: `{ statement, ms, error, stats, write, origin }`. `ms`, `error` and `stats` are what the engine reports for the statement. `origin` says why it ran: `query`, `run`, `subscription` (a re-run of a subscribed statement) or `internal` (the client's own load, seed, migration, import, and scoped add and drop). A listener added after the client became ready sees the statements that complete after it was added; to see the load, add the listener when you create the client.

**What a write is.** `write` is true exactly when some counter in the engine's `stats` is non-zero. It is read from the reply and never guessed from the Cypher text. It is only as complete as the engine's counters: the engine's tests in `tests/unit/engine-assumptions.test.ts` check that creating and deleting nodes and relationships, setting properties, adding and removing labels, and creating and dropping indexes and constraints each move a counter, and a change of some other kind that the engine does not count would not show.

**Parameters** are not in the payload, because they may hold a visitor's data. A listener opts in with `client.on("statement", listener, { params: true })`; its payload then has `params`, the parameters as the JSON text sent to the engine, cut at 4 KiB, with `paramsTruncated: true` when they were cut. A listener that does not opt in never sees them, even when another does.

**The revision.** `client.revision` rises by one on each statement that wrote, the client's own included, and starts again at 0 for each new instance of the engine (each new `generation`); what the client wrote while loading counts as the first of it. The `revision` event, `{ revision, generation }`, fires when it moves: once for each statement you send, and once for each of the client's own jobs (the load, an import, a scoped add or drop). A cache can drop its entries when it moves, and a tool can ask "has anything changed since I looked" by comparing two numbers. A subscription does not re-run on a revision.

**The description.** `client.info` is `null` until the client is ready, then `{ name, kind, readOnly, engine }`: `kind` is `application`, `cache` (a graph with a descriptor that uses the store) or `memory`; `name` is the store's name (`app-<name>`, `rel-<id>`) and `null` for `memory`; `readOnly` is `false`; `engine` is the version of the engine the worker loaded, or `null` if the engine does not say.

## Supported browsers

Tested, in the package's own suite: current Chromium, Firefox and WebKit on desktop. Mobile and older browsers
are not measured. WebKit needs a persistent profile for the origin-private file system (as Playwright's
default WebKit context is not); where the store is unavailable the package loads the graph in memory.

## Conformance check for adapters

`@relate/contrib-web/conformance` exports `runConformance({ baseUrl, profile, browser })` and the scenarios. Serve the
example pages (`conformance/example-site/`) through your adapter and run it for each profile and browser; a failure
names the broken behavior. Playwright is an optional peer dependency used by the runner. The contract is in
`specs/001-core-package/contracts/conformance.md`.

## Develop

```sh
pnpm install
pnpm --filter @relate/contrib-web build
pnpm --filter @relate/contrib-web test:unit
pnpm --filter @relate/contrib-web test:browsers      # Chromium, Firefox and WebKit
pnpm --filter @relate/contrib-web test:conformance
pnpm --filter @relate/contrib-web test:package       # packs the core and installs it in a clean project
pnpm --filter @relate/contrib-web test:trace         # every requirement has a passing, tagged test
pnpm --filter @relate/contrib-web test:application           # application graphs: unit tests against the real engine in Node
pnpm --filter @relate/contrib-web test:application-browsers  # Chromium, Firefox and WebKit
pnpm --filter @relate/contrib-web test:application-trace     # every requirement of specs/006 has a passing, tagged test
```

Load-time baselines are in `tests/baselines/` (one file per browser and environment; `REL_ENV` names the
environment, `REL_UPDATE_BASELINE=1` rewrites them). A run fails when a time is more than twice its baseline.
