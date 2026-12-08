# Implementation Plan: An Explicit No-Timeout and a Bounded Lane Wait

**Branch**: `adr-001-no-timeout-and-lane-wait` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

## Summary

Implement the second 2026-12-07 amendment of ADR-001 in `@relate/contrib-web`. Both options live in the page-side client (`packages/web/src/client`); the worker, protocol and engine are untouched. `timeoutMs` is read once by a small validator that distinguishes a number, `null` (none) and an omitted value. `maxWaitMs` is read by a second validator that accepts it only with `priority: "low"`; a held statement carries a timer that the lane clears whenever it sends, removes or rejects the statement.

## Technical Context

**Language/Version**: TypeScript (ESM); Node 24 for unit tests. **Dependencies**: none new. **Testing**: Vitest in Node with a controllable fake worker (the pattern of specs 013 and 015); Playwright (three browsers) with the real worker for SC-001 and SC-002. **Constraints**: FR-015, no change when unused; adapters untouched.

## Constitution Check

- **I. Decisions Before Code**: implements ADR-001's accepted second 2026-12-07 amendment.
- **II. Core First**: core only.
- **III. The Page Works Without the Graph**: unchanged.
- **IV. Faults Are Contained**: a held statement's timer is cleared on stop, replacement and destroy; no timer outlives its statement.
- **V. Specified Behavior Is Tested and Measured**: every FR tagged `covers-bnd:`; the real-worker behaviour is checked in three browsers.
- **VI. The Engine Stays Upstream**: no engine change.

No violations.

## Design

- `bounds.ts`: `readTimeout(value)` returns a number, `null` or undefined, or throws a `TypeError`; `readMaxWait(value, priority)` returns a positive finite number or undefined, or throws.
- `query`: `null` and omitted both mean no timeout. `run`: `null` means none; omitted means the visitor timeout, as before.
- `Held` gains `timer`. `Lane.shift`, `Lane.remove` and `Lane.rejectAll` clear it, so a stop, a replacement, a destroy and a normal send all end the bound without further code.
- `hold` starts the timer after the statement is queued (so the bound counts from when it is held, after the client is ready), then runs `drain` as before.
- `promote(entry)`: if the client is ready and the lane still holds the entry, remove it and `send` it. `send` is the body that `drain` used to run, extracted so both share it; it keeps `priority: "low"` for the event and counts the timeout from the send.
- `CallOptions` in `types.ts` names the four call options for `query` and `run`.

## Project Structure

```text
specs/016-call-bounds/   spec.md, plan.md, tasks.md, checklists/
packages/web/src/client/{bounds.ts (new), lane.ts, client.ts, types.ts}
packages/web/tests/bounds/{unit,browser,trace}/
packages/web/README.md   the two options and the caution
```
