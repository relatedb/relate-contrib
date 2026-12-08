---
id: ADR-001
title: Dedicated-Worker Hosting with Two Navigation Profiles
status: accepted
rfcs: [RFC-001]
specs: [specs/001-core-package, specs/011-client-observability, specs/013-low-priority-lane, specs/015-statement-attribution, specs/016-call-bounds]
created: 2026-11-01
---

# ADR-001: Dedicated-Worker Hosting with Two Navigation Profiles

## 1. Context

The browser build of Relate is an in-memory database that lives as long as the page or worker that created it. A website's graph (pages and the links between them) has to be loaded into it on every start, and that load costs time in proportion to the graph: replaying 1,000, 5,000 and 20,000 pages through two fixed statements took about 0.16 s, 0.6 s and 2.2 s on the main thread, which is synchronous and freezes the page for that long. In a dedicated worker the page stayed responsive (the longest gap in a 4 ms timer was 5–9 ms at every size), but the load took 1.8–2.8× as long (about 1.4 s at 5,000 pages, 6.3 s at 20,000).

How long an instance can live depends on how the site navigates. With client-side routing one page stays alive across route changes, and a main-thread instance kept in module state served every navigation at about 20 ms. A multi-page site discards the page, and the instance with it, on every navigation. A shared worker did not help a single visitor in one tab: it ended when the old page closed, before the new page connected, so five navigations produced five instances. It also cannot open the origin-private store (the browser's per-origin private file storage, OPFS), which exists only in dedicated workers.

That store restored a 5,000-page graph in about 0.35 s and a 20,000-page graph in 1.3 s, against 1.4 s and 6.3 s to replay in the worker. It has two limits: a second tab cannot open a store another tab holds (`storage locked`), and a worker terminated while running a query kept the store locked for about 2.3 s.

Two faults can end an instance. A statement with about a thousand nested parentheses traps the engine, and so did a cartesian `count(*)` over 5,000 pages; the trapped instance is unusable, and the second error it throws is not classified as a trap by the bundle's own check, `isWasmTrap`. A runaway statement (a three-way cartesian `count(*)`) has no limit of its own and can only be stopped by terminating the worker.

RFC-001 sets out these as independent axes (where the instance runs, what it starts with, how long it lives, how faults are contained). It also proposes a shared core, the package every framework adapter builds on, with a thin adapter per framework that wires the core into that framework's build and rendering. The same instance also serves a different use: a graph that belongs to a single page and has nothing to do with the site's content (a notebook of Cypher examples, a page encoded as a graph, a dashboard driven by data in the page). Relate's cookbook already runs page graphs this way: its engine lives in a module worker that starts on the first click of Run, and its Stop control terminates that worker. This decision fixes one hosting model that covers sites with and without client-side routing, and the host and fault handling that page graphs share.

## 2. Decision

### 2.1 One host: a dedicated worker driven by a client

The instance that holds the site-wide graph runs in a dedicated worker. Page graphs use the same worker host unless a later decision allows a small graph on the main thread; such an instance cannot be stopped by a timeout, so it must not run visitor-typed statements. A small client on the page owns the worker and exposes these operations (exact signatures are left to implementation):

- `generation`: an integer that increases each time the instance is replaced.
- `status`: `loading`, `ready`, `recovering` or `failed` (2.2).
- `query`: takes a statement, its parameters and an optional timeout; resolves with the result, or rejects with a reason (`trap`, `timeout`, `lost` when the instance was replaced mid-call, `stopped` when a visitor stopped the statement, or `failed` when the status is `failed`).
- `subscribe`: registers a query and a listener; the client runs the query when the instance is ready and again after every replacement, calling the listener with the status, the generation and the rows. Components use subscriptions and need no retry code.
- `onGeneration`: registers a listener that is called when a new instance is ready, before subscriptions re-run, so the page can re-apply data it wrote (2.5).
- `retry`: from `failed`, resets the failure count and starts a new attempt.

The graph reaches the worker as plain data (a node-link JSON document, ADR-002, with an optional descriptor, ADR-003: a small document beside the data that names the graph, its revision, the data's location and its indexes) and is loaded by a fixed set of parameterized statements. Link endpoints are resolved through the element ids the engine returns for the nodes, so loading needs no index. Indexes serve queries and are named by the descriptor (ADR-003); a lookup by property without one scans every node with that label (1,000 pages took about 6 s in Node). The build step produces the data and needs no database.

### 2.2 Fault handling, common to every instance and profile

- The worker marks its instance dead at the first trap and answers every later call as a trap; the later error is not relied on to identify the state.
- The client terminates the worker on a trap, a timeout or a worker error, starts a new one, and re-runs the subscriptions.
- An attempt is one start of an instance (the first load or a replacement), and a failure is an attempt that ends without reaching `ready`. After three failures in a row the client stops replacing the instance and sets the status to `failed`. The count starts at zero when `ready` is reached, and a fault from `ready` is not itself a failed attempt.
- While `failed`, calls reject with `failed` and nothing is replaced until `retry` starts a new attempt with the count at zero. A browser without worker support is `failed` at once, with no attempts.
- The client never sends a failure report; how a page words a failure is the page's choice.
- A statement that comes from a visitor (a query box) has either a timeout or a visible Stop control (the cookbook uses Stop); both terminate the worker. Fixed statements the site ships need neither. The core's default timeout is configurable and is chosen at implementation.
- Opening a store that reports `storage locked` is retried, starting at 100 ms and backing off to 500 ms, for up to 5 s (the release after a mid-query termination took about 2.3 s). If the store is still locked, the page continues with an in-memory instance loaded by replay for that view.

### 2.3 Profile `persistent` (site-wide graph, client-side routing)

The client is held in module state in the page that persists, or inside an island the router keeps across route changes, so it survives them; a client created by an island that remounts is lost on each navigation. The worker starts once per visit. Components unsubscribe their queries when they unmount and register them again on arrival; a kept island registers again on the router's page-load event, which also fires on history back and forward. Work that finishes after a component has gone is ignored. Arrival at a page (the router's page-load event) and departure (the router's before-swap event, or unmounting of the component) drive the page-scoped data in 2.5. An origin-private store is optional: when configured and the graph has a descriptor, the worker restores from it and replays only when the store is empty or stale, which shortens repeat visits. A client in `failed` stays `failed` across route changes until the page calls `retry`.

### 2.4 Profile `per-page` (site-wide graph, multi-page, no router)

Each page starts its own worker; no instance is shared across pages. Departure, which drops the view's page-scoped data (2.5), runs from `pagehide`, since a multi-page navigation fires no router event. The origin-private store is on by default when the graph has a descriptor (ADR-003): the worker restores the graph from it and replays the data when the store is empty, locked by another tab, or stale. Staleness is decided by comparing the `revision` in the descriptor with the copy of the descriptor the worker keeps beside the store (ADR-003 2.4, 2.5); on a mismatch the worker resets the store (which wipes and reopens it) and replays. Without a descriptor there is no store. The store's name comes from the descriptor's `id`, so sites on one origin do not share a store. A new page starts a fresh attempt, so `failed` does not carry from one page to the next.

The site author chooses the profile in the adapter's configuration (`navigation`, with the values `client-routing` and `multi-page`). An adapter may default to `persistent` where its framework has a client-side router, but the configured value decides.

### 2.5 Page-scoped data and rendering

- Page-scoped data (for example notes about a few site pages) is added over the shared graph on arrival and dropped on departure with a match on a `scope` property and a detach-delete. The scope identifies the page view, not the page, so two tabs on the same page cannot remove each other's data. After a replacement the page re-adds the current view's data from an `onGeneration` listener.
- With a store, page-scoped data would otherwise outlive the page. The worker therefore removes every scoped node when it starts, and the departure hook drops the current view's data.
- A component's first render must not depend on the instance. It shows a placeholder, and the result arrives through a subscription. The measured mismatch (a React text-content error on the first client-side navigation after the instance was ready) came from a component that read the instance during its first render.
- Navigation links and content must work with no instance: they are in the server-rendered page.

### 2.6 Page graphs

A graph that belongs to one page uses the same host, client and fault handling. It lives for one page view, stays in memory (no store, since nothing outlives the page) and is seeded from data the page supplies, not from the site's graph data. It may start on first use, as the cookbook's engine does on the first click of Run, instead of at page load. The profiles above govern only the site-wide graph. How such graphs are authored and delivered, how several on one page are hosted, what state a replacement must restore after the visitor has edited the graph, and whether a small graph may run on the main thread are decided separately (RFC-002 and the decisions that follow it).

### 2.7 Left to other decisions

Where the `.wasm` binary is served from and how it is handed to the worker, how statement results are reshaped into plain rows for components, the framework-specific wiring of the client, and hosting in server and build-time runtimes (RFC-001 7.5) are separate decisions.

## 3. Alternatives Considered

- **A shared worker.** Rejected: it ended between the pages of a one-tab multi-page visit and gave a new instance each time, and it cannot open the origin-private store. It helps only when several tabs are open at once.
- **An iframe shell that holds the worker, with the site's pages inside a frame.** Rejected for now: it reimplements client-side routing (address bar, history, scroll, focus, search indexing) by hand, a same-origin frame typically shares the page's thread, and it adds nothing to the store or fault handling. It was not tested; it remains a candidate for a follow-up spike for a multi-page site that wants one instance across pages.
- **A main-thread instance kept in module state.** Rejected as the default: it served navigations at about 20 ms but froze the page for the length of the replay (0.6 s at 5,000 pages). Kept as a fallback for a graph small enough that the measured freeze is acceptable.
- **A shared worker that starts the dedicated worker holding the store, so several tabs share one store.** Not evaluated. It would not help a one-tab multi-page visit (the shared worker still ends between pages), but it would answer the one-tab-at-a-time limit of the store. A candidate if sharing across tabs matters.
- **A service worker as the host.** Rejected: the browser stops a service worker when it is idle and restarts it on demand, so it cannot hold an in-memory instance for a visit.
- **Per-page replay with no store on a multi-page site.** Rejected: every page load pays the full replay, in a worker 0.3 s at 1,000 pages and about 1.4 s at 5,000. The store restored 4–5× faster.
- **Only the `persistent` profile (require a client-side router).** Rejected: some sites cannot adopt one, and the choice is the site author's.
- **Replacing a failed instance without limit, with growing waits.** Rejected: a document that always crashes would use the CPU for the whole visit, and the page would never reach a failed state it can show. The limit of three failures is a default chosen to absorb a one-off crash and end quickly; it is not measured.

## 4. Consequences

- A visitor waits longer for the graph than on the main thread (replay in the worker took 1.8–2.8× as long) but the page stays responsive. Components must render a usable placeholder until the first result.
- A first visit with a store pays the replay and writes the store (1.49 s against about 1.4 s without it at 5,000 pages). It also fetches the descriptor and writes the stored copy of it (ADR-003). Repeat visits restore in about 0.35 s at 5,000 pages and 1.3 s at 20,000, still growing with the graph.
- The store serves one tab at a time. A second tab replays in memory after the bounded retry, so its startup is the replay time.
- Replacing a failed instance costs a full load (about 0.3 s at 1,000 pages, 1.5 s at 5,000, 6.8 s at 20,000), or a restore (about 0.36 s at 5,000 pages) when a store is available. A worker terminated mid-query can keep the store locked for about 2.3 s, hence the retry.
- A statement a visitor types can trap or hang the engine, so a query box must use a timeout and must be built on the replacement path.
- `failed` is a fourth state that components render. A document that crashes the engine on every load ends in it after three attempts and stays there until the page calls `retry`; the rule is specified here and tested in the core package.
- Acceptance gate: the worker handle survives client-side route changes, observed with the router's simulated swap path or in a browser that renders the page. SPIKE-005 observed it with the simulated path (module state and a kept island, over link clicks, history traversal and programmatic navigation), so the gate is met. An observation with the browser's view transitions in a rendering browser is still open.
- With the loader of ADR-002 a worker loads 20,000 pages in 2.3 to 2.7 s in Chromium, Firefox and WebKit (single runs), against 6.3 s for the indexed replay of the spikes; restoring 5,000 pages from a store took 217 to 310 ms (core package tests).
- Page-scoped writes against an open store cost about 14 ms to add and 3 ms to drop for 50 notes and 50 relationships, against 11 ms and 2 ms in memory (SPIKE-005).
- A worker runs one statement at a time, so a running statement delays the first result of the next page until it finishes.
- The shared example site and its conformance check (RFC-001 3) run under both profiles.
- Not verified:
  - the worker handle surviving route changes with the browser's view transitions, and under the routers of other frameworks;
  - the staleness check (ADR-003), the sweep of leftover scoped data at start-up, and the bounded retry: each is covered by a test in the core package and none is timed;
  - browser support beyond Chromium, Firefox and WebKit on desktop, where the store works in all three;
  - the figures, which are single runs in an embedded browser.
- Follow-up: a run with view transitions in a rendering browser, and a spike on the staleness check; separate decisions for the binary location and result shape (RFC-001 7.7, 7.9).
- RFC-001 questions this decision settles: the interface half of 7.2 (generation, status, timeout, subscriptions, `onGeneration`), 7.4 (overlay on the shared instance, keyed by view) and the shared-worker question in 7.6 (rejected). It leaves open why replay is slower in a worker and whether the store can serve several tabs (7.3), recovery without a full load (7.2), and hydration in other frameworks (7.10).

## 5. Related

- RFCs: RFC-001
- Evidence: `design/spikes/SPIKE-003-astro-client-side-navigation/SPIKE.md`, `design/spikes/SPIKE-004-worker-hosting-and-faults/SPIKE.md`, `design/spikes/SPIKE-005-worker-survival-across-navigation/SPIKE.md`
- Prior art for page graphs, in the Relate repository: ADR-0130 (tested recipes with in-page cells run in a module worker), ADR-0151 (graph view with node expansion from the page's database)

## 6. Amendments

- 2026-11-02: added the `failed` status, the three-attempt rule, `retry`, and the `stopped` and `failed` rejection reasons (2.1, 2.2, 2.3, 2.4). Without a stopping rule, a document that crashes the engine on every load would replace the worker without end, or leave the status at `recovering` with nothing for the page to show. The core package specification (`specs/001-core-package/spec.md`, FR-002, FR-009, FR-033) defines the behavior and its tests.
- 2026-11-02: replaced the metadata node and the site identifier with the descriptor of ADR-003 (2.4), and replaced the index on a lookup property with endpoint resolution through element ids (2.1), as ADR-002's loading mechanism and ADR-003 describe.
- 2026-11-02: recorded the results of the core package's tests in the consequences (4).
- 2026-11-27 (proposed, relatedb/relate-contrib#20, #21, #24): the client reports what it does and what it is (2.1). Three additions to the client's public surface, all optional to use and free when unused. A page, a test, an error reporter or a developer tool can then observe a client without wrapping every call site:

  1. **A `statement` event.** `Events` gains `statement: { statement, ms, error, stats, write, origin }`, emitted once per statement the worker runs. `origin` is `query`, `run`, `subscription` (a re-run of a subscribed statement) or `internal` (the client's own load, seed, migration and import statements). `ms` is the time the engine reports, `error` is the envelope's error or null, and `stats` is the envelope's counters. `write` is true exactly when any counter in `stats` is non-zero; it is read from the envelope and never inferred from the Cypher text. Parameters are not in the payload, since they may hold a visitor's data. A listener opts in with `client.on("statement", listener, { params: true })`; the payload then carries `params`, serialised and cut at 4 KiB with a truncation marker. As with every event (FR-036 of `specs/001-core-package/spec.md`), the payload is built only when a listener exists, so a page that does not listen pays nothing.
  2. **A write revision.** `client.revision` is a number that rises by one on each statement whose `write` is true, internal statements included, and restarts at 0 with each new `generation`. A `revision` event, `{ revision, generation }`, fires when it moves. The rule is the same `write` rule as the `statement` event, so the two cannot disagree. Whether `subscribe` re-runs on a revision is not decided here; today a subscription re-runs only as it did before.
  3. **A client description.** `client.info` is `{ name, kind, readOnly, engine }` once the status is `ready`, and `null` before. `kind` is `application`, `cache` or `memory` (an unnamed in-memory graph); `name` is the store name for the first two and `null` for `memory`; `readOnly` is `false` until a read-only open mode exists (relatedb/relate-contrib#22); `engine` is the version of the engine instance the worker loaded.

  **Limits.** `write` is only as complete as the engine's counters: a change the engine does not count (if any) is invisible to the event and to the revision. Asking the engine's maintainers to confirm that every kind of change moves a counter is an open item; until they do, the package documents the rule rather than promising the property. `client.revision` does not move on a replacement of the worker that restores the same data, only `generation` does.

  **Not decided here.** A read-only open mode (#22), a low-priority statement lane (#23) and a development-only registry of clients for external tools (#25) are separate decisions; #25 is argued after these three, because they show what a tool reads. The specification that implements this amendment (a new `specs/` entry for the core) will tag each requirement and name this ADR.

- 2026-11-28 (proposed, relatedb/relate-contrib#23): a low-priority lane for statements (2.1). The worker runs one statement at a time, and the engine's `execute` is synchronous, so a long statement from a background task (a prefetch, an index, an export, a developer tool) delays the page's own statements by its whole duration; an ordered window of 500 rows at 100,000 elements took about 0.1 to 1.7 s on relate 1.4.0.

  1. **The option.** `query` and `run` accept `priority: "low"` beside `timeoutMs`; the default is `"normal"` and behaves as today. `subscribe` is unchanged.
  2. **The rule.** A low statement is held by the client and sent to the worker only when no normal statement is in flight or waiting, so a normal statement that arrives while a low one is queued goes first and a low statement never overtakes a normal one. Low statements keep their order among themselves. The lane lives in the page-side client, not the worker, because the worker takes messages in arrival order and cannot reorder what the client has already sent.
  3. **What it cannot do.** A statement already running cannot be interrupted, so a normal statement that arrives during a low one waits for it. The lane limits the harm to statements still queued; it is not preemption. The documentation says so beside the option.
  4. **Interaction with the rest.** A low statement is an ordinary statement once sent: it emits the `statement` event with its `origin`, moves the revision if it writes, and counts in the visitor timeout of `run` only from when it is sent, not while it waits. A worker replacement or `destroy` rejects held low statements as it rejects pending ones. Whether `statement` reports the lane (a `priority` field) is left to the specification.
  5. **A caution to document.** A `timeoutMs` makes the client replace the worker, which discards a graph held in memory; a tool that must not disturb the page sends a low statement with no timeout.

- 2026-11-29 (implemented, specs/013-low-priority-lane): the low-priority lane of 2026-11-28 (relatedb/relate-contrib#23) is built in the page-side client, with the worker, protocol and engine unchanged. The question the amendment left to the specification is decided: the `statement` event carries a `priority` field, `"normal"` or `"low"`, on every statement (additive). "In flight or waiting" is read as: any pending request (a subscription re-run and a scoped add or drop included), a normal call still waiting for the client to be ready, or another low statement in flight. A held low statement is not aged, so continuous normal traffic starves it; the documentation says so. `stop` on a held `run` removes it without replacing the instance.

- 2026-11-28 (proposed, relatedb/relate-contrib#25): a development-only registry of clients for external tools (2.1). A browser extension or a standalone tool cannot reach into a page's modules; it can only look for a known global, as React's devtools do. This is a proposal to weigh against a package whose hosting model is kept small, so the decision is narrow and reversible.

  1. **A separate subpath.** `@relate/contrib-web/devtools` exports `registerClient(client, name)`, which returns an unregister function. Nothing in the main entry imports it, changes, or grows; a build that does not import the subpath carries nothing, which a size check of the main entry verifies.
  2. **The registry.** A documented global, `globalThis.__RELATE_CLIENTS__`, holds a map from name to the client's public surface (`status`, `info`, `revision`, `on`, `query`, `subscribe`; nothing the page does not already hold). A tool reads the map, so a tool that loads late learns of clients that already exist. The registry also dispatches `relate:client-registered` and `relate:client-unregistered` events on `globalThis`, so a tool learns of later ones. A client is unregistered by the function `registerClient` returned, and automatically on `destroy`. Registering a second client under a name in use fails with an error; the name is the page's to choose.
  3. **Development only.** The function does nothing when `process.env.NODE_ENV === "production"` where a bundler replaces it, and registers on any other build. The page, not the package, decides whether to import the subpath.
  4. **Privacy.** The registry exposes what the page already holds, so a tool can query a visitor's graph; that is the point of a devtool and the reason for the development-only rule. The `params` opt-in of the `statement` event applies to a tool's listener as to any other.
  5. **Out of scope.** What a tool does with the registry, the tool's own packaging, and a protocol between a tool and a page beyond the global and its two events.

  The specifications that implement these two amendments tag each requirement and name this ADR. The read-only open mode of #22 is decided in ADR-009 (2026-11-28 amendment).

- 2026-12-07 (proposed, relatedb/relate-contrib#90, #91, #92): a tool that sends its own statements and also observes a client (a console, a profiler, a devtools panel) needs three things the client does not give it: to tell its statements from the page's, to know which graph state a result describes, and to tell a stop it asked for from a crash (2.1, 2.2). All three are additive; a page that uses none of them sees no change.

  1. **A statement id and a caller label.** `query` and `run` accept `label`, a string chosen by the caller (`{ label: "devtools" }`). Every statement the client sends gets an `id`, a string unique within the client, including the client's own internal statements and subscription re-runs. The `statement` event gains `id` and `label` (`null` when none was given). The result of `query` and `run` carries the same `id`, and `run` returns it at once as `{ result, stop, id }`. A tool filters on `label` when the event arrives and correlates on `id` afterwards. The label is a convention between a page and its tools; the package does not interpret it.
  2. **The revision a result was produced at.** The result of `query` and `run` gains `revision` and `generation`, and the `statement` event gains the same two fields. The client takes them as it processes the reply, in the order the worker ran the statements, so the value is the graph state after that statement: for a read, the state it read; for a write, the state including that write. A caller no longer reads `client.revision` after the reply and risks the value of a later write. The new fields sit beside the engine's envelope; a name the envelope already uses is not overwritten, and the specification checks the envelope for collisions.
  3. **A cause on a lost statement.** When the client replaces the worker, each statement it rejects with `lost` carries a `cause`: `"stopped"` (a `stop()` on a running statement), `"timeout"` (a `timeoutMs` or the visitor timeout), `"trap"` (the engine trapped) or `"worker-error"` (the worker failed or exited). The reason stays `lost`, so existing handling is unchanged; a caller that wants to retry what a stop took with it reads the cause. The statement that was stopped or timed out keeps the reason it has today.

  **Limits.** A stop still replaces the worker, so the other statements in flight are still rejected; this amendment lets a caller tell why, not avoid it. Re-sending pending reads to the new instance, which is safe only for reads and never for a write, is a change to the replacement itself and is left to the specification, with the default staying as it is. A write that was in flight keeps rejecting.

  **Not decided here.** An explicit no-timeout for `run` (#93), a row cap applied in the worker (#94; whether the engine can stop producing rows is a question for relate) and a bound on the low lane's wait (#95) are separate decisions, as is the development-only registry of #25, which these changes show the shape of. The specification that implements this amendment tags each requirement and names this ADR.

- 2026-12-07 (implemented, specs/015-statement-attribution): the amendment above is built in the page-side client, with the worker, protocol and engine unchanged. Decided in the specification: the `id` is assigned when the call is accepted (so `run` and a held low statement already have it), from a counter of the client's own that never restarts; the revision on an event is the revision after that statement, computed before the `revision` event fires, so the `statement` event still comes first; the client's own statements get ids and no label; the new result fields are added to the engine's envelope object, which supersedes the earlier test that pinned the result as exactly the engine's envelope (two existing tests, one in the observability unit suite and one in the core's browser suite, were changed to check the engine's own fields, plus the three new ones). Re-sending pending reads after a replacement is not part of this change. The no-listener cost joins the nightly performance run.

- 2026-12-07 (proposed, relatedb/relate-contrib#93, #95): two small options on the core client's statement calls, both additive (2.1, 2.2). The first lets a caller say it wants no timeout; the second bounds how long a low-priority statement can be held. A page that uses neither sees no change.

  1. **An explicit no-timeout.** `timeoutMs` on `query` and `run` accepts `null`, meaning no timeout. For `run`, whose omitted value is replaced by the client's visitor timeout (10 s by default), `null` is the way to keep `stop()` and drop the timeout; for `query`, which has none unless given, `null` is the same as omitting it. A number keeps its meaning, including `0`, and an omitted value keeps today's behaviour. Any other value is rejected before anything is sent, as a bad `priority` is. The client-wide `visitorTimeoutMs` option is not changed here: turning the default off for a whole client is a separate decision.
  2. **A bounded wait for the low lane.** `query` and `run` accept `maxWaitMs` beside `priority: "low"`, a positive finite number of milliseconds. A low statement still held when it has waited that long (counted from when the client accepted it as ready to hold, not from the call, so a statement waiting for the client to be ready does not spend it) is sent to the worker at once, as a normal statement arriving at that moment would be: after what is already sent, before anything that arrives later. The default stays unbounded. `maxWaitMs` with a statement that is not low is rejected before anything is sent, since it could only be a mistake.
  3. **What promotion does and does not do.** A promoted statement is no longer behind the lane's rule, but it cannot interrupt a statement already running, so it still waits for that one. Promotion is per statement: low statements ahead of it in the lane that have not yet waited out their own bound stay held, so a statement with a short bound can run before an earlier one with none. The `statement` event keeps reporting `priority: "low"`, what the caller asked for. `stop` on a held `run`, a worker replacement and `destroy` clear the bound as they clear the hold. The `timeoutMs` of a promoted `run` counts from when it is sent, as for any low statement.
  4. **A caution to document.** With continuous normal traffic and a `maxWaitMs`, background work still runs, at the cost of delaying the statements that arrive behind it by its whole duration; a bound turns starvation into bounded delay, not into no delay.

  **Not decided here.** A client-wide switch for the visitor timeout, aging of held statements by the lane itself, and the row cap (#94) and the registry (#25) stay separate. The specification that implements this amendment tags each requirement and names this ADR.

- 2026-12-07 (implemented, specs/016-call-bounds): the second amendment above is built in the page-side client, with the worker, protocol and engine unchanged. Decided in the specification: a non-number, non-`null` `timeoutMs` and an invalid or misplaced `maxWaitMs` fail with a `TypeError` before anything is sent, as a bad `priority` does; the bound is a timer on the held statement that the lane clears when it sends, removes or rejects it, so a stop, a replacement and `destroy` need no separate handling; the timer starts when the statement is held, after the client is ready.
