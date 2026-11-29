# Feature Specification: Open a Stored Graph Read-Only, As It Is

**Feature Branch**: `read-only-inspect` (spec directory `012-read-only-inspect`)

**Created**: 2026-11-29

**Derived From**: ADR-009 (design/adr/ADR-009-application-graphs-in-the-core.md), amendment of 2026-11-28

**Status**: Draft

**Input**: User description: "Implement ADR-009's 2026-11-28 amendment for the core package, from relatedb/relate-contrib#22: an `inspect` option on `createClient` that opens a stored graph read-only, without seeding, migrating or writing the catalog."

## Overview

A page's graph client (`@relate/contrib-web`) can open a stored graph only as an application that owns it. Application mode seeds an empty store, migrates an older one, writes the catalog entry and accepts writes. A tool that only wants to look at what is stored (an export tool, an admin viewer, a debugging page, a shared embed) cannot use it: opening a store in application mode would change it, would fail on a store the application would refuse, and needs the application's own name, version and seed.

This feature adds an `inspect` option that opens a stored graph as it is. The client loads it once, answers queries, refuses writes, and leaves the store and the catalog exactly as it found them. The decisions are in ADR-009's 2026-11-28 amendment and are not restated here; the requirements name them.

Who it serves:

- **Tool authors** (an export tool, an admin viewer, a debugging page) want to read any stored graph the origin holds, including one the owning application would refuse to open.
- **Page authors** who embed a graph for display want a guarantee that the page cannot change it.
- **Package consumers who do not use it** want nothing to change.

Terms: a *store* is one durable graph, named `app-<name>` for an application's and `rel-<id>` for a content cache's (the names `listGraphs` returns). *Inspecting* means opening a store read-only. The *engine's read-only open* is the engine's own mode that loads a store once and refuses every write with an error in the result.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Read a stored graph without changing it (Priority: P1)

A developer creates a client with `inspect: { store: "app-notes" }`. The client opens that store read-only and becomes ready. Queries return what is stored. A statement that would write is refused with the engine's error, and the stored data and the catalog are the same afterwards, byte for byte in what a reader can observe.

**Why this priority**: this is the feature. Every other story is a boundary around it.

**Independent Test**: fill an application store through application mode, close it, open it with `inspect` in a real browser, read it, attempt a write, and compare the store and the catalog before and after.

**Acceptance Scenarios**:

1. **Given** a stored application graph, **When** a client is created with `inspect` naming its store, **Then** the client becomes ready and a query returns the stored nodes.
2. **Given** an inspect client, **When** a write statement is sent through `query` or `run`, **Then** the result carries the engine's error, no data changes and no exception is thrown.
3. **Given** a stored graph, **When** it is inspected and then opened in application mode by its owner, **Then** the owner finds the data and the catalog entry exactly as before the inspection.
4. **Given** a stored content-cache graph (`rel-<id>`), **When** it is inspected, **Then** it opens read-only in the same way.
5. **Given** an inspect client, **When** it is ready, **Then** `client.info` is `{ name: <store>, kind: "application" | "cache", readOnly: true, engine }`.

---

### User Story 2 - See stores the owner would refuse (Priority: P1)

A debugging page inspects a store that the owning application cannot open: one whose version is newer than the code, one whose seeding or import was interrupted, or one with no catalog entry. The inspect client opens it and reports it as it is, so the developer can see the data that caused the failure.

**Why this priority**: it is the case that application mode cannot serve at all, and the reason a separate mode exists.

**Independent Test**: leave stores in each state (newer version, interrupted import, no entry) and inspect each.

**Acceptance Scenarios**:

1. **Given** a store whose catalog entry is at a version newer than any code that is running, **When** it is inspected, **Then** it opens and its data is readable.
2. **Given** a store whose entry says `seeding` or `importing` (an interrupted operation), **When** it is inspected, **Then** it opens, is not reset, and the entry is not changed.
3. **Given** a store with data and no catalog entry, **When** it is inspected, **Then** it opens and is readable, and no entry is written.
4. **Given** a catalog that cannot be read, **When** a store is inspected, **Then** the store still opens, since the mode never needs the catalog's answer.

---

### User Story 3 - Fail clearly when there is nothing to read, or the store is busy (Priority: P2)

An inspect client names a store that does not exist, or one that another tab holds. The client says which, and does not create anything.

**Why this priority**: the failures a tool author meets first, and the ones that must not silently create or hang.

**Independent Test**: inspect a name that was never stored; hold a store in one tab and inspect it from another.

**Acceptance Scenarios**:

1. **Given** a store name with no stored graph, **When** a client inspects it, **Then** the client fails with the diagnostic `store-missing` and no store, directory or catalog entry is created.
2. **Given** a store held by another tab, **When** a client inspects it with the default, **Then** the status shows it is waiting, and the client becomes ready when the other tab releases the store.
3. **Given** a store held by another tab and `whenLocked: "fail"`, **When** a client inspects it, **Then** after the bounded retry the client fails with the diagnostic `store-locked`.
4. **Given** a browser with no origin-private storage, **When** a client inspects a store, **Then** the client fails with the diagnostic `unavailable`.
5. **Given** an invalid store name, **When** `createClient` is called, **Then** it throws at once, before anything starts, naming the rule.

---

### User Story 4 - Writes through any other call are refused (Priority: P2)

An inspect client offers the same calls as any client. The calls that change a graph or its stored identity (adding or dropping a scoped document, resetting, importing) are refused with a clear error, and export is refused because it describes an application the inspect client does not own.

**Why this priority**: the guarantee "the page cannot change it" has to hold for the whole surface, not only for statements.

**Independent Test**: call each of them on an inspect client and check the error and that nothing changed.

**Acceptance Scenarios**:

1. **Given** an inspect client, **When** `addScoped`, `dropScope`, `resetApplication` or `importApplication` is called, **Then** it rejects with an error saying the client is read-only, and nothing changes.
2. **Given** an inspect client, **When** `exportApplication` is called, **Then** it rejects with an error saying export is for application clients.
3. **Given** an inspect client, **When** `subscribe` is used, **Then** it works as for any client and re-runs only as before.
4. **Given** an inspect client, **When** statements run, **Then** the `statement` event, the `revision` counter (which stays at 0, since no statement writes) and `client.info` behave as for any client.

---

### Edge Cases

- `inspect` given together with `graph` or `application`: `createClient` throws; exactly one source is allowed.
- A store that is empty (opened and never filled): it opens and queries return no rows; nothing is seeded.
- A store another tab holds *read-only* (a second inspect client): whether the engine allows two read-only holders is measured, and the documented behaviour follows the measurement.
- A page hidden or left (multi-page navigation): the client releases the store as an application client does, so the next page does not find it held, and a page restored from the back-forward cache starts again.
- A worker that traps and is replaced: the replacement reopens read-only; nothing else changes.
- The owner opens the store while an inspect client holds it: the owner waits as it does for any holder; this is documented beside the option.
- A store name that looks valid but belongs to a different origin's data: not possible; storage is per origin.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `createClient` MUST accept `inspect: { store, whenLocked? }` as a graph source, exactly one of `graph`, `application` and `inspect` being given; any other combination MUST throw at creation, before anything starts (ADR-009 amendment 2026-11-28, item 1).
- **FR-002**: `inspect.store` MUST be validated at creation against the store names the catalog lists (`app-<name>` and `rel-<id>`, with the rules of the name and id); an invalid value MUST throw naming the rule.
- **FR-003**: An inspect client MUST open the named store with the engine's read-only open, and MUST NOT seed it, migrate it, reset it, run any statement of its own that writes, or write the catalog (item 2).
- **FR-004**: A store that does not exist MUST fail the client with the diagnostic `store-missing`, and the open MUST NOT create the store, its directory or any catalog entry.
- **FR-005**: An inspect client MUST open a store in any catalog state, including a version newer than the code, an interrupted operation, a missing entry and an unreadable catalog, and MUST report it as it is without interpreting or changing the entry (item 2).
- **FR-006**: A write statement sent through `query` or `run` MUST resolve with the engine's error in the result and MUST NOT throw; no data changes (item 3).
- **FR-007**: `client.info` of a ready inspect client MUST be `{ name: <store>, kind: "application" | "cache", readOnly: true, engine }`, the kind following the store's prefix; `readOnly` MUST be `false` for every other client (item 4).
- **FR-008**: A store held by another tab MUST be retried with the bounded retry of ADR-001; with `whenLocked: "wait"` (default) the client MUST then wait and report that it is waiting, and with `whenLocked: "fail"` it MUST fail with the diagnostic `store-locked`. `"memory"` is not offered: an inspected graph has no empty in-memory stand-in (item 1, as amended on implementation).
- **FR-009**: A browser with no origin-private storage MUST fail the client with the diagnostic `unavailable`.
- **FR-010**: `addScoped`, `dropScope`, `resetApplication` and `importApplication` on an inspect client MUST reject with an error saying the client is read-only, and `exportApplication` MUST reject saying it is for application clients; none of them changes anything.
- **FR-011**: An inspect client MUST release its store when the page is hidden or left and start again when the page is restored, as an application client does, so a store is not left held (item 6).
- **FR-012**: A replaced worker MUST reopen the store read-only (item 6), and the failure rules of ADR-001 (three attempts, `failed`, `retry`) apply as for any client; the diagnostics `store-missing` and `store-locked` MUST NOT be retried, since a repeat cannot change the answer.
- **FR-013**: Everything a client without `inspect` does MUST be unchanged: no existing public name, option, event, result or timing changes; with `inspect`, the `statement` and `revision` events, `subscribe`, `status`, `generation` and the failure rules work as for any client.
- **FR-014**: The package's documentation MUST describe the option, the diagnostics, the calls refused, the exclusive-handle limit (an inspected store makes its owner wait, and an owner makes the inspector wait), and that reading a store its owner is using is not offered.

### Key Entities

- **Inspect option**: the store's name and what to do when it is held.
- **Inspect client**: a client whose session is read-only and whose store and catalog entry are left as found.
- **Diagnostics**: `store-missing` and `store-locked` join the existing failure reasons.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After inspecting, in each of Chromium, Firefox and WebKit, an application store and its catalog entry compare equal to their state before (same data, same entry including its update time), for each catalog state in User Story 2, in 100 % of runs.
- **SC-002**: A write attempted by any call of an inspect client changes nothing in 100 % of the attempts listed in User Stories 1 and 4, in the three browsers.
- **SC-003**: Inspecting a name that was never stored creates no store directory and no catalog entry, in the three browsers.
- **SC-004**: Opening a stored graph of 100,000 nodes read-only becomes ready no more slowly than opening it in application mode (single measurement per browser, recorded).
- **SC-005**: Every existing test of the core and of every adapter passes unchanged.
- **SC-006**: Every requirement and success criterion has at least one passing, tagged test, checked by a trace command (tags `covers-insp:`).

## Assumptions

- ADR-009 and its 2026-11-28 amendment are accepted; changes to the decisions go to the ADR first.
- The engine's read-only open (`RelateDb.open(uri, true)`) refuses writes with an error in the result. Whether it creates a missing store, what it does when another holder has the store, and whether it permits two read-only holders are not documented; they are measured at planning, and the requirements above that depend on them are confirmed or corrected by that measurement.
- The amendment's `whenLocked: "memory"` is replaced by `"fail"` (FR-008); the ADR is amended to match on implementation.
- The catalog entry of a store is not shown by `client.info`; a tool that wants the entry's state and version reads it with `listGraphs`.
- Reading a store while its owner holds it, and an `inspect` option on the adapters, are out of scope; adapters pass `createClient` options through and need no change.
- Minimum supported engine is the workspace's supported engine (1.3.0 to 1.4.x).
