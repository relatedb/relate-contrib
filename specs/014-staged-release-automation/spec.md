# Feature Specification: Staged Release and After-Release Reconcile

**Feature Branch**: `staged-release-automation` (spec directory `014-staged-release-automation`)

**Created**: 2026-11-30

**Derived From**: ADR-013 (design/adr/ADR-013-release-process-and-engine-sync.md)

**Superseded in part (2026-12-08)**: the release workflow no longer stages; it publishes directly behind a reviewer's approval (specs/017-direct-publish, ADR-013 amendment 2026-12-08). FR-001, FR-002, FR-003 (staging), FR-014, FR-015, SC-001 and SC-003 describe the staged flow, which `stage-publish.ts` and its tests keep for a later lane; the wait, the after-release workflow and their requirements stand.
**Status**: Implemented (the real-registry behaviour is proven by the first release under this flow)

**Input**: User description: "ADR-013 (amendment 2026-11-30, accepted): stage a release on the version tag, wait for peers, and reconcile after release."

## Overview

A release of a package starts when an administrator creates the version tag `<package name>@<version>` (specs/010-release-workflows). Today the workflow then publishes the package live, a dependent's tag is refused unless its peer is already on the registry, and nothing checks the published package afterwards or announces it.

This feature automates everything after the tag except one approval. The release workflow *stages* the package at the registry, where the version is held privately until a maintainer approves it with two-factor authentication. A dependent's run *waits* for its peers to appear, so tags of a core and its dependents can be pushed together. A separate *after-release* workflow finds versions that have become public, checks them against the repository, and creates the GitHub Release and, for minor and major releases, the blog issue.

Terms: *staged* is the registry's state for a version that was submitted by the workflow and is not yet public; *approving* is the maintainer's act that makes it public. A *reconcile* is an idempotent pass that brings the repository's records (releases, issues) in line with what is on the registry.

The specification implements the 2026-11-30 amendment of ADR-013 and does not restate its decisions. Out of scope: creating tags automatically, the engine-release lane, first releases by hand, approving automatically.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A tag stages the package for approval (Priority: P1)

An administrator pushes the tag of a package. The workflow builds, runs the checks and the gate, and stages the package. A maintainer sees in the run summary that the package is staged and where to approve it.

**Why this priority**: it is the release itself, and it removes the possibility that a workflow credential makes a package public.

**Independent Test**: run the workflow's publish step against a stand-in command and a rehearsal, and compare the command that was run and the summary text.

**Acceptance Scenarios**:

1. **Given** a real run (publishing enabled, a valid tag, the gate passed), **When** the publish step runs, **Then** it stages the tarball with provenance and does not publish it live.
2. **Given** the stage succeeded, **When** the run ends, **Then** the summary holds npm's own output and the address of the registry's staged-packages page for that package.
3. **Given** a rehearsal, **When** the workflow runs, **Then** nothing is staged or published and no registry credential is used, as before.
4. **Given** staging fails, **When** the run ends, **Then** the run fails and the summary says nothing was published.

---

### User Story 2 - Tags of a core and its dependents can be pushed together (Priority: P1)

An administrator pushes the tag of the core and, straight after, the tags of its adapters. Each adapter's run waits until the core is public, and then proceeds.

**Why this priority**: without it the administrator must tag one package, wait for an approval, and come back; the amendment makes approval a human step that can take hours.

**Independent Test**: unit-test the waiting script against a stand-in registry that publishes the peer after some polls, never, and with a version outside the range.

**Acceptance Scenarios**:

1. **Given** every `@relate` peer is already public at an accepted version, **When** a real run reaches the wait, **Then** it continues at once.
2. **Given** a peer becomes public while the run waits, **When** the next poll sees it at an accepted version, **Then** the run continues to the gate.
3. **Given** a peer does not become public within the limit (three hours by default, configurable), **When** the limit passes, **Then** the run fails and the message names the peer and the range it needs.
4. **Given** the peer is public but at a version its range does not accept, **When** the run waits, **Then** it keeps waiting until the limit, and the message names the versions seen.
5. **Given** the registry cannot be reached, **When** a poll fails, **Then** the poll counts as "not yet", and a run that never gets an answer fails at the limit saying the registry gave none; no failure is taken for an answer that the peer is present.
6. **Given** a rehearsal or a package with no `@relate` peer, **When** the run reaches the wait, **Then** it does not wait.

---

### User Story 3 - A public version is verified and recorded (Priority: P1)

After a maintainer approves the staged package, the after-release workflow finds it, checks it, and creates a GitHub Release from the package's changelog entry. For a minor or major version it also opens a blog issue.

**Why this priority**: approval happens outside the repository, so nothing else records the release or proves the public artifact matches the repository.

**Independent Test**: unit-test the reconcile against a stand-in registry, a stand-in repository host and fixture tags, manifests and changelogs.

**Acceptance Scenarios**:

1. **Given** a tag on the main branch whose version is public and has no GitHub Release, **When** the workflow runs, **Then** it verifies the package and creates a Release named by the tag, whose text is the package's changelog entry for that version.
2. **Given** the verification, **Then** it checks that the provenance attestation is present and names this repository, that the published peer and engine ranges equal the manifest's at the tag, and that a clean install resolves every entry point the manifest names.
3. **Given** a version whose patch number is 0, **When** its Release is created, **Then** a blog issue is opened for it; **Given** a patch version above 0, **Then** none is.
4. **Given** a verification fails, **When** the workflow runs, **Then** an issue is opened (or commented on, if one is open for that tag) through the existing failure reporter, naming the check and the finding, and no Release is created; the next run tries again.
5. **Given** a tag that already has a Release, **When** the workflow runs again, **Then** it does nothing for that tag, and a blog issue is never opened twice.
6. **Given** a tag whose version is not on the registry, **When** seven days have passed since the tag was created, **Then** a comment is added to one tracking issue saying the version is awaiting approval or was rejected; there is one such issue, and a repeat run adds no duplicate for the same tag and day.
7. **Given** the workflow is started by hand, **When** it runs, **Then** it does the same as the hourly run.

---

### User Story 4 - The setup is written down (Priority: P2)

A maintainer reads `docs/releasing.md` and knows what to configure at the registry (the trusted publisher allows staged publishing) and who approves and how.

**Why this priority**: the workflow is useless without the registry configuration, which nothing in the repository can set.

**Independent Test**: a documentation test that the page names the staged flow, the approver, the wait, and the after-release workflow, and that no stale statement (a live publish on the tag) remains.

**Acceptance Scenarios**:

1. **Given** the page, **Then** it describes the staged release, who may approve and how (website or command), the wait and its limit, the after-release workflow and its issues, and the registry setting.
2. **Given** the page, **Then** it records as open: what the staging command prints (the stage identifier) and whether a stage expires.

---

### Edge Cases

- A rejected stage: the tag remains with no public version; after seven days it is reported as awaiting approval or rejected.
- A package republished after a rejection: the same version cannot be staged twice, so a new version and tag are needed; the old tag keeps its comment.
- Two runs of the after-release workflow overlap: only one runs at a time, and the second waits.
- A tag not on the main branch, or whose name does not match a package: ignored.
- A changelog with no entry for the version: the verification fails and says so, and no Release is created.
- A package at 0.x: the blog rule uses the patch number only, as ADR-013 amends it; `0.1.0` counts.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A real release MUST stage the package with provenance and MUST NOT publish it live (ADR-013, amendment 2.6).
- **FR-002**: The run summary of a staged release MUST hold the registry tool's output and the address of the package's staged-packages page.
- **FR-003**: Staging MUST stay behind the existing conditions: a valid version tag, the publishing switch, the checks and the gate; a rehearsal MUST NOT stage, use a credential or hold an `id-token` permission.
- **FR-004**: Before the gate, a real run MUST wait until every `@relate` peer of the package is on the registry at a version its declared range accepts, polling at an interval, for up to a limit that defaults to three hours and can be set.
- **FR-005**: On reaching the limit, the run MUST fail with a message naming each missing peer, its range and any versions seen; a registry that gives no answer MUST NOT count as the peer being present.
- **FR-006**: The release gate MUST be unchanged.
- **FR-007**: An `after-release` workflow MUST run hourly and on manual start, one run at a time, with only the permissions it needs (read the repository, write releases and issues).
- **FR-008**: For each tag `<name>@<version>` on the main branch whose version is on the registry and that has no GitHub Release, it MUST verify the published package (FR-009) and then create a Release from the package's changelog entry.
- **FR-009**: The verification MUST check that the provenance attestation is present and names this repository, that the published peer and engine ranges equal those in the manifest at the tag, and that a clean install resolves every entry point the manifest names; and MUST fail when the changelog has no entry for the version.
- **FR-010**: A failed verification MUST open or comment on one issue per tag through the existing failure reporter, MUST NOT create a Release, and MUST be retried by the next run.
- **FR-011**: For a version whose patch number is 0, the workflow MUST open one blog issue when it creates the Release, and MUST NOT open a second for the same tag.
- **FR-012**: A tag with no registry version seven days after it was created MUST get a comment on a single tracking issue, once per tag.
- **FR-013**: The workflow MUST be idempotent: a tag with a Release is skipped, and a rerun after a partial failure completes what is missing without duplicating anything.
- **FR-014**: `docs/releasing.md` MUST describe the staged flow, the registry setting, the approver, the wait, the after-release workflow, and the open items (FR-015).
- **FR-015**: The open items MUST be recorded: what the staging command prints (the stage identifier) and whether an unapproved stage expires are not documented by the registry.
- **FR-016**: Every requirement and success criterion MUST have a passing test tagged with its identifier, checked by a trace script like the other features'.

### Key Entities

- **Release tag**: `<package name>@<version>` on the main branch; the unit the reconcile works on. It has a creation time and a state: awaiting approval, public and unrecorded, recorded.
- **Staged version**: a package version held at the registry until approved.
- **Verification result**: for one public version, a pass or a list of named findings.
- **Reconcile record**: the GitHub Release, the blog issue, and the failure and tracking issues; together they make a tag's state visible.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a tag is pushed, the only manual step before a version is public is one approval by a maintainer; every other step (staging, waiting, verification, the Release, the blog issue) needs no one.
- **SC-002**: The tags of a core and all its dependents can be pushed within one minute of each other, and every dependent's run reaches staging after the core is approved, with no re-run.
- **SC-003**: No credential available to the workflows can make a version public.
- **SC-004**: Within two hours of a version becoming public, its Release exists, or an issue says which check failed.
- **SC-005**: Running the after-release workflow twice in a row creates no duplicate Release, blog issue or tracking comment.
- **SC-006**: A reader of `docs/releasing.md` can set up the registry and approve a release without other documents.

## Assumptions

- The registry's staged publishing is available to this scope, and each package's trusted publisher is allowed to stage (a registry setting; ADR-013 amendment).
- The staging tool needs npm 11.15.0 or later and Node 22.14.0 or later, which the release workflow already installs.
- Approving, rejecting and listing staged versions are done by a maintainer with publish access and two-factor authentication; the workflow's credential cannot do them.
- The workflow's own token can create Releases and issues; no new secret is added.
- Every package keeps a changelog with one heading per version.
- A real release can be proven only on a real registry; the tests use a stand-in registry, a stand-in repository host and a stand-in staging command, and the first real release under this flow is the check of the open items.
