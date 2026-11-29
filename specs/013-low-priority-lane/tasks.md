# Tasks: A Low-Priority Lane for Statements

- [X] T001 Add `priority` to `query`/`run` option types, `Priority` type and `StatementEvent.priority` in packages/web/src/client/types.ts; export `Priority` from packages/web/src/index.ts
- [X] T002 Implement the lane queue in packages/web/src/client/lane.ts (FIFO, remove by entry, reject all)
- [X] T003 Wire the lane into packages/web/src/client/client.ts: option validation (FR-001), normalWaiting count, drain (FR-002 to FR-004), timeouts from send (FR-009, FR-010), stop on held run (FR-009), rejection on fault/destroy (FR-011), priority on the statement event (FR-007)
- [X] T004 [P] Unit tests with a fake worker in packages/web/tests/lane/unit/lane.test.ts (tags covers-lane: FR-001 to FR-004, FR-006, FR-008 to FR-012)
- [X] T005 [P] Browser tests in packages/web/tests/lane/browser/lane.spec.ts with config playwright.lane.config.ts (FR-013, SC-001, SC-002)
- [X] T006 Trace checker packages/web/tests/lane/trace/check-trace-lane.ts and scripts test:lane, test:lane-browsers, test:lane-trace (both package.json files, aggregates, full.yml)
- [X] T007 Document the option, no-preemption and timeout caution in packages/web/README.md; update CLAUDE.md; changeset .changeset/low-priority-lane.md
- [X] T008 Record the `priority` field decision and implementation in ADR-001 amendment entry
- [X] T009 Run build, typecheck, unit, new browser suites, existing core suites; push and open PR
