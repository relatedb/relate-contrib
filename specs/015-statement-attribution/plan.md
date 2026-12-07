# Implementation Plan: Statement Attribution, Result Revision and Loss Cause

**Branch**: `015-statement-attribution` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

## Summary

Implement the 2026-12-07 amendment of ADR-001 in `@relate/contrib-web`. All of it lives in the page-side client (`packages/web/src/client`): the worker, the protocol and the engine are untouched. A statement gets a string `id` when its call is accepted (a counter of its own, separate from the request ids the client already uses to match replies) and an optional caller `label`. When its reply is processed, the client stamps `revision` and `generation` onto the result and the `statement` event, in worker order. A worker replacement passes its reason to `rejectPending` as a `cause` on each `lost` error.

## Technical Context

**Language/Version**: TypeScript (ESM); Node 24 for unit tests. **Dependencies**: none new. **Testing**: Vitest in Node with the existing fake-worker pattern for ordering, causes and the no-listener cost; Playwright (three browsers) with the real worker for SC-001. **Constraints**: FR-014, no change when unused; every existing suite passes unchanged (SC-005); adapters untouched.

## Constitution Check

- **I. Decisions Before Code**: implements ADR-001's accepted 2026-12-07 amendment; the one thing it leaves to the specification (re-sending reads) is decided here as not in this change.
- **II. Core First**: core only.
- **III. The Page Works Without the Graph**: unchanged.
- **IV. Faults Are Contained**: the cause only labels a rejection the client already makes; no new fault path.
- **V. Specified Behavior Is Tested and Measured**: every FR tagged `covers-attr:`; attribution checked in three browsers; the no-listener cost joins the nightly performance test.
- **VI. The Engine Stays Upstream**: no engine change; the engine's envelope keys are never overwritten (FR-009).

No violations.

## Design

- **Identity.** `nextStatementId` counter on the client; `"s" + n`. Assigned in `query`, `run`, `execute` (subscription re-runs) and, for the worker's own statements, in `reportRecord`. `label` is validated by one helper (`readLabel`, a `TypeError` for a non-string) used by `query` and `run`, as `readPriority` is.
- **Pending meta** gains `statementId` and `label`. A held (low) statement carries both from the call, so its id exists before it is sent.
- **Stamp.** In the `result` handler, `reportStatement` computes the revision after the statement (the current count, plus one when the statement wrote) before it emits, builds the event with `id`, `label`, `revision`, `generation`, then steps the revision as today, so the `statement` event still precedes the `revision` event. The same stamp is assigned onto the result object only for a key the envelope does not already hold.
- **Result type.** `query` resolves with `Stamped` (the envelope plus `id`, `revision` and `generation`); `Run` gains `id`. Both are additive types.
- **Cause.** `GraphError` gains an optional `cause` of the four values the `replaced` event already carries. `fault(reason)` passes it to `rejectPending`. The sites that reject `lost` for other reasons (destroy, reset, restore, failure to start) set no cause. The stopped or timed-out statement is rejected before `fault` is called and keeps its reason.
- **Re-sending reads**: not done; recorded as a later opt-in.

## Project Structure

```text
specs/015-statement-attribution/   spec.md, plan.md, tasks.md, checklists/
packages/web/src/client/{client.ts, statements.ts, types.ts, label.ts (new)}   identity, stamp, run id
packages/web/src/errors.ts                                                     the cause
packages/web/tests/attribution/{unit,browser,trace}/
packages/web/README.md                                                         the three additions
```
