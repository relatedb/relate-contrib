# Tasks: Direct Publish

**Tests**: required (FR-009). Each test file starts with `// covers-dp: FR-…, SC-…`.

- [X] T001 `scripts/release/publish-package.ts` and `tests/publish-package.test.ts` (FR-001, FR-002, FR-005, FR-006)
- [X] T002 `release.yml`: the publish step, the report step, the header; `tests/workflows.test.ts` and `tests/direct-workflow.test.ts` (FR-001, FR-003, FR-004, SC-002, SC-003)
- [X] T003 after-release comment text and wait-peers message; their tests (FR-008, SC-003)
- [X] T004 supersede notes in specs/014; adjust `staged-docs.test.ts` to the new document
- [X] T005 `docs/releasing.md`; `tests/direct-docs.test.ts` (FR-007, SC-004)
- [X] T006 `check-trace-direct.ts`, `test:direct-trace`, `release-checks.yml`, `test:traces-all`; `tests/direct-trace.test.ts` (FR-009)
- [X] T007 `pnpm test:release`, `pnpm release:check`, the traces, then push and open one PR
