# Feature Specification: Statement Attribution, Result Revision and Loss Cause

**Feature Branch**: `015-statement-attribution`

**Created**: 2026-12-07

**Derived From**: ADR-001 (design/adr/ADR-001-worker-hosting-profiles.md), amendment of 2026-12-07

**Status**: Implemented

**Input**: User description: "Implement ADR-001's 2026-12-07 amendment for the core package, from relatedb/relate-contrib#90, #91 and #92: a label and an id per statement, the revision and generation a result was produced at, and a cause on a statement lost to a worker replacement. All additive."

## Overview

A tool that sends its own statements and also observes the client (a console, a profiler, a devtools panel) cannot do three things today:

- **Tell its statements from the page's.** The `statement` event reports every statement the worker runs and does not say who sent it, so a tool recognises its own by comparing statement text in order, and mistakes an identical statement from the page for its own.
- **Know which graph state a result describes.** The client has `client.revision`, but a caller can only read it after the reply arrives, and a write may have landed in between, so the value it reads is not the one the statement saw.
- **Tell a stop it asked for from a crash.** Ending a running statement replaces the worker, which rejects every statement in flight, the page's own included, with the same `lost` that an engine trap produces. A tool with a Stop control makes the page's statements fail, and the page cannot tell why.

This feature adds a caller `label` and a per-statement `id` (reported on the `statement` event and the result), the `revision` and `generation` of the graph state after each statement (on the result and the event), and a `cause` on each statement rejected as `lost` when the client replaces the worker. Everything is additive: a page that uses none of it sees no change. The decisions are in ADR-001's 2026-12-07 amendment and are not restated here; the requirements name them.

Who it serves:

- **Tool authors** (a console, a profiler, a devtools panel) who send statements beside the page's and observe the same client.
- **Page authors** who want to know why a statement was lost, so they can retry what a stop took with it.
- **Package consumers who use none of it** want nothing to change.

Terms: a *statement* is any statement the client sends to the worker: from `query` or `run`, a subscription re-run, or the client's own load, seed, migration and import (an *internal* statement). The *result* is what `query` and `run` resolve with. The *replacement* of the worker is the client ending the running instance and starting another, after a trap, a timeout, a worker error or a stop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A tool recognises its own statements (Priority: P1)

A tool sends statements with `label: "devtools"` while a page sends its own, including one with identical text. A listener on `statement` receives every statement with its `id` and `label`; the tool selects its own by `label` as each event arrives, and matches a result to its event by `id`.

**Why this priority**: this is the attribution problem the feature exists for.

**Independent Test**: with a real worker, send the same statement text once with a label and once without; check the events and results.

**Acceptance Scenarios**:

1. **Given** a listener on `statement`, **When** `query(s, p, { label: "x" })` and `query(s)` both run, **Then** two events are emitted, one with `label: "x"` and one with `label: null`, each with a different `id`.
2. **Given** a `query`, **When** it resolves, **Then** its result carries the same `id` as its event.
3. **Given** a `run`, **When** it returns, **Then** `{ result, stop, id }` is available at once, and the `id` equals that of the event and of the resolved result.
4. **Given** a subscription re-run or an internal statement, **When** its event is emitted, **Then** it has a unique `id` and `label: null`.

### User Story 2 - A result says which graph state it describes (Priority: P1)

A tool compares a result with the current graph. Each result and each `statement` event carries the `revision` and `generation` after that statement, taken in the order the worker ran the statements, so a write that lands later does not change what an earlier result reports.

**Independent Test**: run a read, then a write, then a read, with the replies handled in order; compare each result's revision with the count of writes up to and including that statement.

**Acceptance Scenarios**:

1. **Given** a graph at revision 0, **When** a read runs, **Then** its result and event report `revision: 0` and the current `generation`.
2. **Given** a write, **When** it completes, **Then** its result and event report the revision including that write (one more than before).
3. **Given** a write sent immediately after a read, **When** both replies have arrived, **Then** the read's result reports the revision before the write, whatever `client.revision` reads by then.
4. **Given** a worker replacement, **When** a statement runs on the new instance, **Then** its `generation` is the new one and its `revision` restarts as `client.revision` does.

### User Story 3 - A caller can tell why a statement was lost (Priority: P1)

A page's statement is in flight when a tool stops a running statement. The page's statement is rejected as `lost` with `cause: "stopped"`, which it tells apart from `"trap"`, `"timeout"` and `"worker-error"` and can retry if it is a read.

**Independent Test**: with a controllable worker, put a statement in flight, then cause each of the four replacements, and read the cause of the rejection.

**Acceptance Scenarios**:

1. **Given** a statement in flight and a running `run` ended with `stop()`, **When** the worker is replaced, **Then** the in-flight statement rejects with reason `lost` and `cause: "stopped"`.
2. **Given** a statement in flight, **When** a `timeoutMs` or the visitor timeout fires, **Then** every other statement in flight rejects as `lost` with `cause: "timeout"`.
3. **Given** a statement in flight, **When** the engine traps, **Then** the others reject as `lost` with `cause: "trap"`; **When** the worker fails or exits, **Then** with `cause: "worker-error"`.
4. **Given** the statement that was stopped or timed out, **When** it rejects, **Then** it keeps the reason it has today.

### User Story 4 - Nothing else changes (Priority: P2)

Calls without a label, code that ignores `id`, `revision` and `cause`, and every existing behaviour are unchanged.

**Acceptance Scenarios**:

1. **Given** the existing test suites, **When** they run, **Then** they pass unchanged.
2. **Given** a `label` that is not a string, **When** `query` or `run` is called, **Then** it fails with a clear error before anything is sent.
3. **Given** a `lost` that does not come from a worker replacement (the client destroyed, the instance reset, the page restored, the instance failed to start), **When** it rejects a statement, **Then** it carries no `cause`.

### Edge Cases

- A result field the engine's envelope already uses (`id`, `revision` or `generation`) is not overwritten; the spec's tests check the envelope for these names, and a collision is resolved by the client keeping the engine's value and the new value being available on the event.
- Ids are unique within one client for its whole life, across worker replacements, so a tool that keeps ids across a replacement does not see one reused.
- A statement is given its `id` when the call is accepted, not when it is sent, so a held low-priority statement and a `run` that returns before its statement is sent already have the id they will use.
- A statement rejected before it reaches the worker (the client not ready, `failed`) has an `id` on its error when it was assigned one, and none otherwise.
- Re-sending pending reads to the new instance after a replacement is not done in this change (see Assumptions).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `query` and `run` accept `label`, a string; a value that is not a string is rejected before anything is sent. The default is no label.
- **FR-002**: Every statement the client sends gets an `id`, a string unique within the client for its whole life, including internal statements and subscription re-runs.
- **FR-003**: The `statement` event carries `id` and `label` (`null` when none was given, and always `null` for internal statements and subscription re-runs).
- **FR-004**: The result of `query` and `run` carries `id`, the same value as its `statement` event.
- **FR-005**: `run` returns `{ result, stop, id }`, with `id` available immediately and equal to the id of its event and result.
- **FR-006**: The result of `query` and `run` carries `revision` and `generation`: the revision after that statement and the generation of the instance that ran it. A statement that does not write reports the revision it read.
- **FR-007**: The `statement` event carries the same `revision` and `generation` as the result of that statement.
- **FR-008**: Revision and generation are taken as the client processes each reply, in the order the worker ran the statements, so a later write never changes an earlier result's values.
- **FR-009**: A field the engine's envelope already uses is not overwritten by `id`, `revision` or `generation`.
- **FR-010**: When the client replaces the worker, each statement it rejects with reason `lost` carries `cause`: `"stopped"` (a `stop()` on a running statement), `"timeout"` (`timeoutMs` or the visitor timeout), `"trap"` (an engine trap) or `"worker-error"` (a worker failure or exit). The cause equals the `reason` of the `replaced` event for the same replacement.
- **FR-011**: The reason of a rejection stays `lost`; code that ignores `cause` behaves as before.
- **FR-012**: The statement that was stopped or timed out keeps the reason it has today (`stopped`, or the timeout's existing rejection), with no change.
- **FR-013**: A `lost` that does not arise from a worker replacement (destroy, reset, restore, failure to start) has no `cause`.
- **FR-014**: With none of `label`, `id`, `revision`, `generation` or `cause` read, behaviour, messages and cost are unchanged for a page that does not listen; no payload is built without a listener, as for the existing events (FR-036 of `specs/001-core-package/spec.md`).
- **FR-015**: All of it works in every client mode (in-memory, cache, application, inspect) and for statements held in the low-priority lane.

### Key Entities

- **Statement identity**: an `id` (a client-unique string) and an optional `label` (a caller string), assigned when a statement is accepted and reported on its event and result.
- **Result stamp**: the `revision` and `generation` after a statement, attached to its result and event.
- **Loss cause**: one of `stopped`, `timeout`, `trap`, `worker-error`, attached to a `lost` rejection caused by a replacement.

## Success Criteria *(mandatory)*

- **SC-001**: In a scripted sequence of reads, writes and subscription re-runs from two callers (one labelled), a tool selecting by `label` recovers exactly its own statements in 100 % of runs, including when the statement text is identical, in Node and in Chromium, Firefox and WebKit.
- **SC-002**: For a scripted sequence of reads and writes whose replies interleave with `client.revision` reads, every result's `revision` equals the number of writes up to and including that statement, in 100 % of runs.
- **SC-003**: For each of the four replacements, every statement in flight is rejected as `lost` with the matching `cause`, and none with a wrong or missing one.
- **SC-004**: With no listener and none of the new fields read, the time of a fixed batch of statements is within measurement noise of a client without the feature, as in `specs/011` (SC-003), checked by the nightly performance run.
- **SC-005**: Every existing suite of the core and of every adapter passes unchanged, with two deliberate exceptions: `tests/observability/unit/unchanged.test.ts` and `tests/browser/client.spec.ts` pinned the result as exactly the engine's envelope, which the amendment supersedes. They now check that every field the engine wrote is unchanged and that the three new fields are present.
- **SC-006**: Every requirement and success criterion has at least one passing, tagged test (`covers-attr:`).

## Assumptions

- The new result fields sit beside the engine's envelope on the object `query` and `run` resolve with; they do not change the engine's fields.
- A `statement` event's new fields are additive and do not change its existing fields.
- Re-sending pending reads to the new instance after a replacement is a change to the replacement itself, safe only for reads and never for a write, and it changes what a caller observes. It is recommended as a later, opt-in change and is not part of this one; the default stays as today. A write that was in flight keeps rejecting.
- The cause reuses the reasons the `replaced` event already reports, so no new classification of faults is introduced.

## Out of Scope

An explicit no-timeout for `run` (#93), a row cap applied in the worker (#94), a bound on the low lane's wait (#95), a development-only registry of clients (#25), re-sending pending reads after a replacement, and any change to the engine, the worker protocol's engine messages or to what a statement does.
