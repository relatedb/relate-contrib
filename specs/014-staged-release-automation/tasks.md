---

description: "Task list for staged release and after-release reconcile"
---

# Tasks: Staged Release and After-Release Reconcile

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [contracts/scripts.md](contracts/scripts.md)

**Tests**: required (FR-016). Each test file starts with `// covers-sr: FR-…, SC-…`. Tests use the stand-in registry and fixture workspace in `scripts/release/tests/helpers`, an in-memory `fetch` for the repository host, and a stand-in `npm` command.

## Phase 1: Setup

- [X] T001 Add `test:staged-trace` to `package.json` (`tsx scripts/release/trace/check-trace-staged.ts`) and include it in `test:traces-all`
- [X] T002 [P] Write `scripts/release/trace/check-trace-staged.ts`: every `FR-n` and `SC-n` of `specs/014-staged-release-automation/spec.md` is named in a `covers-sr:` tag in `scripts/release/tests`, and (unless `--static`) the tagged files passed in `scripts/release/reports/vitest.json`

## Phase 2: Foundational

- [X] T003 [P] `scripts/release/lib/changelog.ts`: `entryFor(changelogText, version)` returns the section under `## <version>` or null
- [X] T004 [P] `scripts/release/lib/github.ts`: injectable-`fetch` client with `listTags`, `isOnMain`, `commitDate`, `getRelease`, `createRelease`, `findIssue`, `createIssue`, `listComments`, `addComment`; an unanswered call throws a typed `HostUnreachable`
- [X] T005 [P] `scripts/release/lib/verify-published.ts`: `verifyPublished({name, version, repo, manifestAtTag, registry, fetchImpl, install})` returns a list of named findings (provenance missing or naming another repository; peer or engine range differs from the manifest; entry point missing after a clean install); reuses `entryTargets` from `check-tarball.ts`

## Phase 3: User Story 1 – a tag stages the package (P1)

**Independent test**: the stage script against a stand-in `npm`; the workflow's shape.

- [X] T006 [P] [US1] `scripts/release/tests/stage-publish.test.ts` (FR-001, FR-002, FR-003): the command run is `stage publish --access public --provenance` from the extracted tarball, never `publish`; the summary holds the command's output and the registry page; a failing command fails the script and the summary says nothing was published
- [X] T007 [US1] `scripts/release/stage-publish.ts` per contracts
- [X] T008 [US1] `.github/workflows/release.yml`: replace the `npm publish` step with `stage-publish.ts` (keep pack, tarball check, npm 11.15.0 install); rename the job's summary text to say staged; keep the `npm-publish` environment, `id-token`, and `if: real`
- [X] T009 [US1] Update `scripts/release/tests/workflows.test.ts` for the new job list and add checks: the publish job has no `npm publish`, and a rehearsal's jobs have no `id-token` (FR-003, FR-006)

## Phase 4: User Story 2 – wait for peers (P1)

**Independent test**: the wait script against the stand-in registry.

- [X] T010 [P] [US2] `scripts/release/tests/wait-peers.test.ts` (FR-004, FR-005, FR-006, SC-002): peers present; a peer appearing after some polls; never (message names peer and range); present but out of range (message names versions seen); unreachable registry is "not yet" and fails at the limit; no peers; engine peer ignored
- [X] T011 [US2] `scripts/release/wait-peers.ts` per contracts (default limit 180 minutes, interval 60 seconds)
- [X] T012 [US2] `release.yml`: a `wait` job between `checks` and `gate` that runs `wait-peers.ts` only for a real run (`--limit ${{ vars.PEER_WAIT_MINUTES || 180 }}`), `gate` needs it; the gate step and script are unchanged

## Phase 5: User Story 3 – verify and record (P1)

**Independent test**: the reconcile against stand-ins for the registry, the repository host and the install.

- [X] T013 [P] [US3] `scripts/release/tests/after-release.test.ts` (FR-007 to FR-013, SC-004, SC-005): Release created from the changelog entry; patch 0 opens one blog issue, patch above 0 none; failed verification yields a failure entry and no Release, and the next run retries; tag with a Release skipped; second run creates nothing new; a tag not on main ignored; unpublished tag older than seven days gets one comment on the tracking issue, not repeated, and younger gets none; missing changelog entry is a finding; unreachable host or registry exits non-zero without creating anything
- [X] T014 [P] [US3] `scripts/release/tests/verify-published.test.ts` (FR-009): each finding kind, and a clean pass
- [X] T015 [P] [US3] `scripts/release/tests/changelog.test.ts` (FR-008): entry extraction, absent version, first and last entry
- [X] T016 [US3] `scripts/release/after-release.ts` per contracts, using T003 to T005
- [X] T017 [US3] `.github/workflows/after-release.yml`: cron hourly, `workflow_dispatch`, `concurrency` group without cancel, permissions `contents: read`, `issues: write`, `contents: write` (Releases); job `reconcile` outputs the failures as JSON; job `report` is a matrix over the failures calling `./.github/actions/report-failure` (label `release-verification`)
- [X] T018 [US3] `scripts/release/tests/after-release-workflow.test.ts` (FR-007, FR-010, SC-003): triggers, concurrency, permissions, no `id-token`, no secret other than the workflow token, report job uses the existing action

## Phase 6: User Story 4 – documentation (P2)

- [X] T019 [P] [US4] `scripts/release/tests/staged-docs.test.ts` (FR-014, FR-015, SC-006): `docs/releasing.md` names staged publishing, the approver and both ways to approve, the wait and its limit, the after-release workflow and its issue labels, the registry setting, the open items, and no longer says the tag publishes live
- [X] T020 [US4] Update `docs/releasing.md` (the later-release section, settings, a new "After a release" section) and `README`-level mentions if any; update `CLAUDE.md` commands and state sentence; add a changeset-free note (tooling only, no package changes)

## Phase 7: Polish

- [X] T021 Run `pnpm test:release`, `pnpm test:staged-trace`, `pnpm test:release-trace`, `pnpm release:check`, `pnpm typecheck`; fix findings
- [X] T022 Add the 2026-11-30 implementation entry to ADR-013 section 6 (open items as they stand); mark tasks done

## Dependencies

Phase 2 before Phases 3 to 5; Phases 3, 4 and 5 are independent except that T008, T009 and T012 edit `release.yml` and `workflows.test.ts` in order. T016 needs T003 to T005. T021 last.
