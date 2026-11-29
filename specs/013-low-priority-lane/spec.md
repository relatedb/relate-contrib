# Feature Specification: A Low-Priority Lane for Statements

**Feature Branch**: `low-priority-lane` (spec directory `013-low-priority-lane`)

**Created**: 2026-11-29

**Derived From**: ADR-001 (design/adr/ADR-001-worker-hosting-profiles.md), amendment of 2026-11-28

**Status**: Draft

**Input**: User description: "Implement ADR-001's 2026-11-28 amendment for the core package, from relatedb/relate-contrib#23: a `priority: "low"` option on `query` and `run`, held by the client until no normal statement is in flight or waiting."

## Overview

The graph worker runs one statement at a time, and the engine's `execute` cannot be interrupted. A page that prefetches, indexes or exports in the background competes with its own interface, and so does a developer tool: at 100,000 elements an ordered window of 500 rows took about 0.1 to 1.7 s on engine 1.4.0, and every statement behind it waits that long.

This feature lets a caller mark a statement as low priority. The client holds it and hands it to the worker only when nothing else of the page's is in flight or waiting, so queued background work never delays the page's own statements. It cannot stop a statement that is already running; it limits the harm to statements still queued. The decisions are in ADR-001's 2026-11-28 amendment and are not restated here; the requirements name them.

Who it serves:

- **Page authors** who prefetch or export in the background want their interface statements first.
- **Tool authors** (an admin viewer, a debugging panel) want to query without competing with the page.
- **Package consumers who do not use it** want nothing to change.

Terms: a *normal statement* is any statement not marked low, including the re-runs of a subscription and the scoped add and drop calls. A *low statement* is one sent with `priority: "low"`. The *lane* is the page-side queue of held low statements.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Background work yields to the page (Priority: P1)

A developer sends several low statements, then a normal one. The normal statement is answered before any low statement that had not yet been sent, and the low statements are answered afterwards, in the order they were sent.

**Why this priority**: this is the feature; the other stories bound it.

**Independent Test**: with a real worker, queue low statements behind a running one, send a normal statement, and record the order in which the worker runs them.

**Acceptance Scenarios**:

1. **Given** a statement running and three low statements queued, **When** a normal statement is sent, **Then** it runs next, ahead of all three, and the low statements then run in the order they were sent.
2. **Given** no normal statement in flight or waiting, **When** a low statement is sent, **Then** it runs without delay.
3. **Given** a low statement running, **When** a normal statement is sent, **Then** it waits for the running statement (the lane does not preempt) and runs before any other low statement.

### User Story 2 - A low statement behaves as a statement (Priority: P1)

A low statement returns the same results, errors and events as a normal one: the `statement` event, the write revision, the visitor timeout and stop control of `run`.

**Independent Test**: send the same statements normally and as low and compare results, events and revisions.

**Acceptance Scenarios**:

1. **Given** a listener on `statement`, **When** a low statement runs, **Then** one event is emitted with its `origin` and a `priority` of `"low"`; normal statements report `"normal"`.
2. **Given** a low statement that writes, **When** it completes, **Then** `client.revision` rises by one.
3. **Given** a low `run` with a timeout, **When** it waits in the lane, **Then** the timeout does not run until it is sent.
4. **Given** a low `run` still held, **When** `stop` is called, **Then** it ends as stopped, never reaches the worker, and the instance is not replaced.

### User Story 3 - Nothing else changes (Priority: P2)

Calls without the option, subscriptions and every existing behaviour are unchanged, and the option is rejected when wrong.

**Acceptance Scenarios**:

1. **Given** the existing test suites, **When** they run, **Then** they pass unchanged.
2. **Given** `priority: "urgent"`, **When** `query` or `run` is called, **Then** it fails with a clear error before anything is sent.
3. **Given** held low statements, **When** the worker is replaced or the client is destroyed, **Then** they reject as pending statements do.

### Edge Cases

- Normal statements arrive continuously: held low statements wait for as long as that lasts (no aging). The documentation says so.
- A low statement called before the client is ready waits for ready, then for the lane rule.
- A low statement with `timeoutMs` that times out after it is sent replaces the worker, as any timeout does; the documentation repeats the caution that this discards an in-memory graph.
- Inspect and application clients accept the option.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `query` and `run` accept `priority: "normal" | "low"` beside `timeoutMs`; the default is `"normal"` and behaves as before. Any other value is rejected before anything is sent.
- **FR-002**: A low statement is sent to the worker only when no normal statement is in flight or waiting (including normal calls still waiting for the client to be ready, subscription re-runs and scoped add or drop calls) and no other low statement is in flight.
- **FR-003**: A normal statement that arrives while a low one is held is sent first; a low statement never overtakes a normal one.
- **FR-004**: Low statements keep their order among themselves.
- **FR-005**: A statement already running is never interrupted; the documentation states this beside the option, with the caution about `timeoutMs`.
- **FR-006**: `subscribe` and its re-runs are unchanged and count as normal.
- **FR-007**: The `statement` event carries a `priority` field, `"normal"` or `"low"`, on every statement.
- **FR-008**: A sent low statement moves `client.revision` when it writes, as any statement does.
- **FR-009**: For `run`, the visitor timeout counts from when the statement is sent; `stop` on a held statement removes it, ends it as stopped and does not replace the instance.
- **FR-010**: For `query`, `timeoutMs` counts from when the statement is sent.
- **FR-011**: A worker replacement or `destroy` rejects held low statements as it rejects pending ones.
- **FR-012**: With no low statement in use, behaviour, messages and cost are unchanged; every existing test passes unchanged.
- **FR-013**: The option works in every client mode (in-memory, cache, application, inspect).

### Key Entities

- **The lane**: the page-side ordered queue of held low statements, each with its statement, parameters, timeout and the caller's promise. Not persisted.

## Success Criteria *(mandatory)*

- **SC-001**: In a real worker in Chromium, Firefox and WebKit, a normal statement sent while low statements are queued runs before every one of them that had not yet been sent.
- **SC-002**: A page that queues 50 low statements and then sends a normal one sees that normal statement answered after at most the one statement already running.
- **SC-003**: Every existing suite passes unchanged.
- **SC-004**: Every requirement above has a passing, tagged test (`covers-lane:`).

## Assumptions

- The default priority needs no new import or option on existing code.
- A `priority` field on the `statement` event is additive and does not change existing payloads' other fields.
- No aging or starvation control: callers who need a low statement to run eventually can stop sending normal ones, or send it normally.

## Out of Scope

Preemption, more than two lanes, aging, a read-only open mode (done in specs/012), a devtools registry (#25), and any change to subscription re-running.
