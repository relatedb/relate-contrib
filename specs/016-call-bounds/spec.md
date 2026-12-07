# Feature Specification: An Explicit No-Timeout and a Bounded Lane Wait

**Feature Branch**: `adr-001-no-timeout-and-lane-wait` (spec directory `016-call-bounds`)

**Created**: 2026-12-07

**Derived From**: ADR-001 (design/adr/ADR-001-worker-hosting-profiles.md), amendment of 2026-12-07 (#93, #95)

**Status**: Implemented

**Input**: User description: "Implement ADR-001's second 2026-12-07 amendment for the core package, from relatedb/relate-contrib#93 and #95: `timeoutMs: null` for no timeout on `query` and `run`, and `maxWaitMs` beside `priority: "low"` to bound how long a low-priority statement is held."

## Overview

Two limits on a statement call have a gap each.

- **A timeout that cannot be turned off.** `query` has no timeout unless one is given, but `run` replaces a missing timeout with the client's visitor timeout (10 s by default). A tool that wants `run`'s `stop()` without its timeout, such as a console where the developer decides when to stop, has to pass the largest value a timer accepts, `2147483647`, which looks arbitrary and is easy to get wrong. A timeout also ends a statement by replacing the worker, so the default has a cost.
- **A lane with no bound.** The low-priority lane holds a statement until the page has nothing else in flight or waiting. While normal statements keep arriving, held low statements wait for ever, so a tool that wants to stay out of the page's way cannot rely on the lane in a page that issues statements continuously, such as one with a subscription that re-runs on every write.

This feature lets `timeoutMs` be `null`, meaning none, and lets a low statement carry `maxWaitMs`, after which it is sent as a normal statement would be. Both are additive: a page that uses neither sees no change. The decisions are in ADR-001's amendment of 2026-12-07 on these two options and are not restated here; the requirements name them.

Who it serves:

- **Tool authors** (a console, an import) who want a stop control and no timeout.
- **Tool authors** (prefetch, indexing, a panel reading windows) who want to stay out of the way but still finish.
- **Package consumers who use neither** want nothing to change.

Terms: the *visitor timeout* is the client's default timeout for `run`. A *held* statement is a low statement waiting in the lane. *Promotion* is sending a held statement because its `maxWaitMs` has passed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A run with no timeout (Priority: P1)

A tool calls `run(statement, params, { timeoutMs: null })`. The statement is not ended by the visitor timeout however long it takes, and `stop()` still ends it.

**Independent Test**: with a short visitor timeout and a statement that takes longer, run it with and without `timeoutMs: null`.

**Acceptance Scenarios**:

1. **Given** a visitor timeout shorter than a statement, **When** it runs with `timeoutMs: null`, **Then** it completes and the worker is not replaced.
2. **Given** the same statement run with the option omitted, **When** the visitor timeout passes, **Then** it ends as a timeout, as today.
3. **Given** a `run` with `timeoutMs: null`, **When** `stop()` is called, **Then** it ends as stopped, as any run does.
4. **Given** `query` with `timeoutMs: null`, **When** it runs, **Then** it behaves as with the option omitted.

### User Story 2 - A low statement that waits no longer than asked (Priority: P1)

A tool sends `query(statement, params, { priority: "low", maxWaitMs: 200 })` in a page that keeps issuing normal statements. After 200 ms it is sent to the worker, behind what is already sent and ahead of anything that arrives later; without the option it would wait as long as the traffic lasts.

**Independent Test**: with a controllable worker, keep a normal statement in flight, hold a low statement with a bound, and observe when it is sent.

**Acceptance Scenarios**:

1. **Given** continuous normal statements, **When** a low statement has waited `maxWaitMs`, **Then** it is sent at once and a normal statement that arrives afterwards is sent after it.
2. **Given** a low statement with `maxWaitMs` and no other traffic, **When** it is called, **Then** it is sent at once by the lane rule, and the bound plays no part.
3. **Given** a statement running when the bound passes, **When** the low statement is promoted, **Then** it waits for the running one, since nothing is interrupted.
4. **Given** two held low statements, the first with no bound and the second with a short one, **When** the second's bound passes, **Then** the second is sent and the first stays held.
5. **Given** a held `run`, **When** `stop()` is called, the worker is replaced, or the client is destroyed, **Then** the statement ends as it does today and is never sent later by its bound.

### User Story 3 - Nothing else changes (Priority: P2)

Calls without the new options and every existing behaviour are unchanged, and wrong values are rejected before anything is sent.

**Acceptance Scenarios**:

1. **Given** the existing test suites, **When** they run, **Then** they pass unchanged.
2. **Given** `timeoutMs` that is neither a number nor `null`, **When** `query` or `run` is called, **Then** it fails with a clear error before anything is sent.
3. **Given** `maxWaitMs` that is not a positive finite number, or `maxWaitMs` with a statement that is not low, **When** `query` or `run` is called, **Then** it fails with a clear error before anything is sent.
4. **Given** the client option for the visitor timeout, **When** it is set, **Then** it works as before for a `run` that omits `timeoutMs`.

### Edge Cases

- `timeoutMs: 0` keeps its meaning (an immediate timeout); only `null` means none.
- A low statement called before the client is ready spends none of its `maxWaitMs` while it waits for ready; the bound counts from when the statement is held.
- A promoted `run`'s timeout counts from when it is sent, as for any low statement.
- With continuous normal traffic, a promoted statement delays the statements behind it by its whole duration: the bound turns starvation into bounded delay, not into no delay. The documentation says so.
- Inspect, application and cache clients accept both options.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `query` and `run` accept `timeoutMs: null`, meaning no timeout.
- **FR-002**: For `run`, `timeoutMs: null` replaces the visitor timeout with none; `stop()` still works.
- **FR-003**: For `query`, `timeoutMs: null` is the same as omitting it.
- **FR-004**: A numeric `timeoutMs` keeps its meaning, including `0`; an omitted value keeps today's behaviour, including the visitor timeout for `run`.
- **FR-005**: A `timeoutMs` that is neither a number nor `null` is rejected before anything is sent.
- **FR-006**: The client's visitor-timeout option is unchanged.
- **FR-007**: `query` and `run` accept `maxWaitMs`, a positive finite number of milliseconds, with `priority: "low"`; any other value is rejected before anything is sent.
- **FR-008**: `maxWaitMs` with a statement that is not low is rejected before anything is sent.
- **FR-009**: A held low statement that has waited `maxWaitMs`, counted from when it was held, is sent at once, as a normal statement arriving then would be: after what is already sent, before anything that arrives later.
- **FR-010**: A promoted statement does not interrupt a statement already running.
- **FR-011**: Promotion is per statement: other held low statements stay held until their own bound or the lane rule sends them.
- **FR-012**: The `statement` event of a promoted statement keeps `priority: "low"`.
- **FR-013**: `stop` on a held `run`, a worker replacement and `destroy` clear a held statement's bound; it is never sent by it afterwards.
- **FR-014**: For a promoted `run`, the timeout counts from when the statement is sent.
- **FR-015**: With neither option in use, behaviour, messages and cost are unchanged, in every client mode; every existing test passes unchanged.

### Key Entities

- **Held statement bound**: for a held low statement, an optional deadline (`maxWaitMs` after it was held), cleared when the statement is sent, stopped, rejected or promoted.

## Success Criteria *(mandatory)*

- **SC-001**: In a real worker in Chromium, Firefox and WebKit, under continuous normal statements, a low statement with `maxWaitMs` is sent within its bound plus the one statement already running, and the same statement without the option is not sent while the traffic lasts.
- **SC-002**: With a visitor timeout shorter than a statement, a `run` with `timeoutMs: null` completes and the worker is not replaced, and the same `run` without it ends as a timeout, in the three browsers.
- **SC-003**: Every existing suite passes unchanged.
- **SC-004**: Every requirement and success criterion has a passing, tagged test (`covers-bnd:`).

## Assumptions

- A `maxWaitMs` that is long compared with the page's traffic has no visible effect; the option matters only where normal statements arrive continuously.
- The new options are additive to the call's options object; neither changes the `statement` event.
- Turning the visitor timeout off for a whole client, and aging of held statements by the lane itself, are separate decisions.

## Out of Scope

A client-wide switch for the visitor timeout, aging by the lane, a row cap (#94), the devtools registry (#25), and any change to subscription re-running.
