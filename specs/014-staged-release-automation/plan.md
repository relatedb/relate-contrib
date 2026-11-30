# Implementation Plan: Staged Release and After-Release Reconcile

**Branch**: `staged-release-automation` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/014-staged-release-automation/spec.md`

## Summary

Three changes to the release tooling of ADR-013 (amendment 2026-11-30): the release workflow's publish job stages the package instead of publishing it; a wait script holds a dependent's run until its peers are public; a new `after-release` workflow verifies public versions and records them (GitHub Release, blog issue, failure and tracking issues). The logic lives in TypeScript scripts under `scripts/release/` with unit tests against stand-ins; the workflows are thin. Mechanics are settled in [research.md](research.md); the script command lines are in [contracts/scripts.md](contracts/scripts.md).

## Technical Context

**Language/Version**: TypeScript (ESM) run with `tsx`, Node 24; GitHub Actions YAML.

**Primary Dependencies**: `semver` (already a root dev dependency); the GitHub REST API through `fetch` with the workflow token (the style of `verify-full.ts`); `npm` 11.15.0 or later on the runner for staging; `git` for reading the manifest at a tag. No new dependency.

**Storage**: none; the state is the registry, the tags and the GitHub Releases and issues.

**Testing**: Vitest in Node (`pnpm test:release`), with the existing stand-in registry, fixture workspaces, a stand-in repository host (an in-memory `fetch`) and a stand-in `npm` command. A trace check (`pnpm test:staged-trace`, tags `covers-sr:`). Workflow shape tests (like `workflows.test.ts`) read the YAML.

**Target Platform**: GitHub-hosted Ubuntu runners; the public npm registry.

**Project Type**: release tooling in an existing pnpm workspace.

**Performance Goals**: none claimed beyond the spec's two-hour record window, which is the hourly cadence plus the run.

**Constraints**: no stored token and no new secret (SC-003); a rehearsal holds no `id-token` and stages nothing (FR-003); the gate is unchanged (FR-006); no package interface changes.

**Scale/Scope**: seven packages; one new workflow, one changed workflow, four new scripts, three small libraries.

## Constitution Check

| Principle | Check | Result |
|---|---|---|
| I. Decisions Before Code | ADR-013 is accepted and carries the 2026-11-30 amendment; the plan adds no decision it lacks. The stage-command details the amendment left open are recorded in research.md. | Pass |
| II. Core First, Thin Adapters | The wait enforces the core-first order that the gate already requires. | Pass |
| III. The Page Works Without the Graph | Untouched. | Pass |
| IV. Faults Are Contained | A registry that gives no answer is never taken for presence (FR-005); a failed verification creates no Release. | Pass |
| V. Specified Behavior Is Tested and Measured | Every FR and SC has a `covers-sr:` test; no speed figure is claimed. The real-registry behaviour is proven only by the first real release (spec Assumptions). | Pass |
| VI. The Engine Stays Upstream | Untouched. | Pass |

No violations. Re-checked after design: no new dependency.

## Project Structure

```text
specs/014-staged-release-automation/   # this feature: spec, plan, research, quickstart, contracts, tasks
scripts/release/
├── lib/
│   ├── github.ts          # new: the few REST calls (tags, releases, issues), fetch injected
│   ├── changelog.ts       # new: a version's entry from a package's CHANGELOG.md
│   └── verify-published.ts# new: the checks on a public version (provenance, ranges, install)
├── wait-peers.ts          # new: FR-004, FR-005
├── stage-publish.ts       # new: FR-001, FR-002: stage a tarball, write the summary
├── after-release.ts       # new: FR-007 to FR-013: the reconcile
├── trace/check-trace-staged.ts  # new: FR-016
└── tests/                 # new test files tagged covers-sr:
.github/workflows/
├── release.yml            # changed: wait job before gate, stage instead of publish
└── after-release.yml      # new: hourly and manual; reconcile job, then a failure-report matrix
docs/releasing.md          # changed: FR-014, FR-015
```

**Structure Decision**: scripts hold all decisions so tests can reach them; workflows only call them. The failure issues use the existing `report-failure` action through a matrix job over the failures the reconcile prints, as the engine-release lane does.

## Complexity Tracking

None.
