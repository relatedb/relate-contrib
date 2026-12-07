# Tasks: An Explicit No-Timeout and a Bounded Lane Wait

**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

- [X] T001 Add `vitest.bounds.config.ts`, `playwright.bounds.config.ts`, scripts `test:bounds`, `test:bounds-browsers`, `test:bounds-trace` in `packages/web/package.json` and the root `package.json` (and the aggregate scripts)
- [X] T002 `packages/web/src/client/bounds.ts`: `readTimeout`, `readMaxWait` (FR-001, FR-005, FR-007, FR-008)
- [X] T003 `lane.ts`: a `timer` on `Held`, cleared by `shift`, `remove` and `rejectAll` (FR-013)
- [X] T004 `client.ts`: `null` timeout for `query` and `run` (FR-001 to FR-004, FR-006)
- [X] T005 `client.ts`: `maxWaitMs` timer, `promote` and `send` (FR-009 to FR-012, FR-014)
- [X] T006 `types.ts`: `CallOptions` (FR-001, FR-007)
- [X] T007 [P] Unit tests `tests/bounds/unit/timeout.test.ts` (FR-001 to FR-006)
- [X] T008 [P] Unit tests `tests/bounds/unit/wait.test.ts` (FR-007 to FR-014)
- [X] T009 [P] Unit tests `tests/bounds/unit/unchanged.test.ts` (FR-015)
- [X] T010 [P] Browser tests `tests/bounds/browser/bounds.spec.ts` in three browsers (SC-001, SC-002)
- [X] T011 Trace check `tests/bounds/trace/check-trace-bounds.ts` (SC-004)
- [X] T012 `README.md` and a docs test `tests/bounds/unit/docs.test.ts`; `CLAUDE.md` and the ADR's implemented note
- [X] T013 Run every existing suite unchanged (FR-015, SC-003)
