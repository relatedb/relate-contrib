# Tasks: Open a Stored Graph Read-Only, As It Is

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/client-api.md](contracts/client-api.md)

Tests carry a `covers-insp:` tag naming the requirements they prove (checked by `test:inspect-trace`). Paths are under `packages/web/`.

## Phase 1: Setup

- [X] T001 Add `vitest.inspect.config.ts`, `playwright.inspect.config.ts` (port 5182, the application harness) and the scripts `test:inspect`, `test:inspect-browsers`, `test:inspect-trace` in `package.json` and the root `package.json`, wired into `test:units`, `test:browsers-all`, `test:traces-all`; add `test:inspect-browsers` to the web suite in `.github/workflows/full.yml`
- [X] T002 Keep the bare-engine probe (`tests/application/browser/harness/probe-worker.ts`, `tests/inspect/browser/engine-readonly.spec.ts`) as the pinned engine behaviours of research R1 to R3, with assertions in place of logging

## Phase 2: Foundational

- [X] T003 Add `readOnly` to `Engine.store` in `src/worker/engine.ts` (`RelateDb.open(uri, true)`), keeping the locked-store error
- [X] T004 Add `InspectInit` and `InitMessage.inspect`, and the reasons `store-missing` and `store-locked` to `InitFailReason` in `src/worker/protocol.ts`; add them to `Diagnostic.reason` and `InspectOptions` and `ClientOptions.inspect` in `src/client/types.ts`, export `InspectOptions` from `src/index.ts`; make both reasons final in `src/client/failure.ts`; add their wording to `src/client/diagnostic.ts`

## Phase 3: User Story 1 and 2 - Read a stored graph as it is (P1)

- [X] T005 [US1] Write `src/worker/inspect/init.ts`: load the engine, check storage is available, check the store directory exists (`store-missing` without opening), open read-only with the bounded retry and `whenLocked`, report storage and `ready`; import nothing from the lifecycle or the catalog's writers
- [X] T006 [US1] Route `init` messages that carry `inspect` to it in `src/worker/worker.ts`
- [X] T007 [US1] Write `src/client/inspect.ts` (validate the option with `splitStoreName`, hold the storage status, watch page hide and restore) and wire the third source into `src/client/client.ts`: exactly-one-source check, init message, `info.readOnly` true and `kind` from the prefix, release and restore on page hide
- [X] T008 [P] [US1] Unit tests: option validation and source exclusivity; `info`; the worker start-up against a fake store (`tests/inspect/unit/`)
- [X] T009 [US1] [US2] Browser tests in the three browsers: read a filled application store, a cache store, refuse a write, store and catalog entry unchanged afterwards, and open stores in each state of User Story 2 (`tests/inspect/browser/inspect.spec.ts`)

## Phase 4: User Story 3 - Fail clearly (P2)

- [X] T010 [US3] Failure paths in `src/worker/inspect/init.ts`: `store-missing` (directory absent, or the engine's "requires an existing WAL"), `store-locked`, `unavailable`, `store-unreadable`; final reasons are not retried
- [X] T011 [US3] Browser tests: missing store creates nothing, held store waits then becomes ready, `whenLocked: "fail"`, no storage (`tests/inspect/browser/failures.spec.ts`)

## Phase 5: User Story 4 - Other writes refused (P2)

- [X] T012 [US4] Refusals in `src/client/client.ts` for `addScoped`, `dropScope`, `resetApplication`, `importApplication`, `exportApplication`; `dropAllScopes` drops nothing
- [X] T013 [P] [US4] Unit and browser tests for each refusal, `subscribe`, the `statement` event and `revision` staying 0 (`tests/inspect/`)

## Phase 6: Polish

- [X] T014 Add the engine-assumptions canary for the read-only behaviours the mode uses (`tests/unit/engine-assumptions.test.ts` or the browser spec) and a measured open time against application mode (SC-004)
- [X] T015 Write the trace checker `tests/inspect/trace/check-trace-inspect.ts` (tags `covers-insp:`)
- [X] T016 Document the option in `README.md` (diagnostics, refusals, the exclusive-handle limit), amend ADR-009 (`whenLocked`, the entry via `listGraphs`, the measured engine behaviours), update `CLAUDE.md` commands and state, add `.changeset/read-only-inspect.md`
- [X] T017 Run every existing core suite unchanged (SC-005) and the new ones in three browsers

## Dependencies

T001 and T002 first; T003 and T004 before T005 to T007; T008 to T013 follow their implementation tasks; T014 to T017 last. T008 and T013 are independent of each other.
