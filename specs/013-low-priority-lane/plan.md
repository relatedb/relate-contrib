# Implementation Plan: A Low-Priority Lane for Statements

**Branch**: `low-priority-lane` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

## Summary

Implement the 2026-11-28 amendment of ADR-001 in `@relate/contrib-web`. The lane lives entirely in the page-side client (`packages/web/src/client/client.ts`, with a small queue in `lane.ts`): the worker, protocol and engine are untouched. A low statement is queued; a drain step sends the head only when the client has no pending request and no normal call waiting for ready. The drain runs whenever a pending request settles, a normal waiter is released, or the client becomes ready.

## Technical Context

**Language/Version**: TypeScript (ESM); Node 24 for unit tests. **Dependencies**: none new. **Testing**: Vitest in Node with a fake worker for ordering, timeout, stop and rejection; Playwright (three browsers) with the real worker for SC-001 and SC-002. **Constraints**: FR-012, no change when unused; adapters untouched.

## Constitution Check

- **I. Decisions Before Code**: implements ADR-001's accepted 2026-11-28 amendment; its open point (a `priority` field on `statement`) is decided here (FR-007) and recorded back in the ADR.
- **II. Core First**: core only.
- **III. The Page Works Without the Graph**: unchanged; a failed client rejects held statements.
- **IV. Faults Are Contained**: held statements reject on replacement or destroy; the lane holds no worker state.
- **V. Specified Behavior Is Tested and Measured**: every FR tagged `covers-lane:`; ordering measured in three browsers.
- **VI. The Engine Stays Upstream**: no engine change.

No violations.

## Design

- `normalWaiting`: count of normal `query`/`run` calls between the call and the moment they are handed to `startRequest`. Together with `pending.size` it answers "in flight or waiting".
- `lane`: array of held entries `{ statement, paramsJson, timeoutMs, origin, resolve, reject, stopped }`.
- `drain()`: if `status === "ready"`, the lane is non-empty, `pending.size === 0` and `normalWaiting === 0`, shift the head and `startRequest` it (timeout counts from here), chaining its result to the held promise. Called from `take`, after waiters resolve, and after each normal call is handed over.
- `rejectPending` also rejects every held entry; `destroy` and `fault` use it.
- `Pending.meta.priority` and `StatementEvent.priority` carry the lane to the event.
- `stop()` on a held `run` removes the entry from the lane and rejects `stopped` without `fault`.
- Option validation in one helper used by `query` and `run`.

## Project Structure

```text
specs/013-low-priority-lane/   spec.md, plan.md, tasks.md, checklists/
packages/web/src/client/{client.ts, lane.ts (new), types.ts}   the option, the lane, the event field
packages/web/tests/lane/{unit,browser,trace}/
packages/web/README.md         the option and its caution
```
