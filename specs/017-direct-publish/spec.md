# Feature Specification: Direct Publish Behind a Reviewer's Approval

**Feature Branch**: `direct-publish`
**Created**: 2026-12-08
**Status**: Implemented
**Derived From**: ADR-013 (design/adr/ADR-013-release-process-and-engine-sync.md), amendment 2026-12-08

## Summary

A version tag releases one package. Today the release workflow stages the package at the registry, and a maintainer approves it there with two-factor authentication before it is public. This specification moves the approval into the repository: the workflow publishes directly, and the `publish` job waits for a required reviewer of the `npm-publish` environment. Staging stays available in the repository for a later lane that follows the engine without a person's tag.

## User Scenarios

### US1 (P1): a maintainer releases a package with one tag and one approval in GitHub

A maintainer pushes `<name>@<version>`. The workflow builds, runs the checks, waits for peers and passes the gate. The `publish` job then waits for a reviewer's approval of the `npm-publish` environment; once approved it publishes with provenance, and the version is public when the job ends.

**Acceptance**: after approval, no further step is needed for the version to be public; a rehearsal still publishes nothing and needs no approval, credential or `id-token`.

### US2 (P2): the core and its dependents are released together

Tags of a core and its dependents are pushed together. A dependent's run waits for its peers to be public, which now happens when the core's job ends, and needs no registry approval in between.

### US3 (P3): the maintainers can still stage

`stage-publish.ts` and its tests remain, and `docs/releasing.md` says when staging is for: a lane that proposes releases without a tag. The release workflow does not call it.

## Requirements

- **FR-001**: A real release MUST publish the packed tarball with provenance through the registry's trusted publishing, with no stored token, and MUST NOT stage it.
- **FR-002**: The run summary of a published release MUST name the package, the version and the commit, and say the version is public.
- **FR-003**: Publishing MUST stay behind the existing conditions: a valid version tag, the publishing switch, the checks and the gate; a rehearsal MUST NOT publish, use a credential or hold an `id-token` permission.
- **FR-004**: The `publish` job MUST run in the `npm-publish` environment, which is where a required reviewer's approval is given before the job starts; no job that checks, waits or gates runs in it.
- **FR-005**: A failure of the registry tool MUST fail the job and the summary MUST say nothing was published.
- **FR-006**: A version already on the registry MUST fail the publish with the registry's message; the workflow MUST NOT retry it or move a tag.
- **FR-007**: `docs/releasing.md` MUST describe the direct flow, the reviewer approval and where it is set, the registry setting that allows direct publishing, and what staging is kept for.
- **FR-008**: The after-release workflow's comment on a tag with no public version after seven days MUST say the approval was not given or the run failed, not that a staged version awaits approval.
- **FR-009**: Every requirement and success criterion MUST have a passing test tagged with its identifier, checked by a trace script like the other features'.

## Success Criteria

- **SC-001**: After a tag is pushed and a reviewer approves the job, the version is public with no further step.
- **SC-002**: No release job other than `publish` can publish or holds `id-token`.
- **SC-003**: The tags of a core and its dependents can be pushed together and every dependent's run reaches publishing after the core is public, with no re-run and no approval at the registry.
- **SC-004**: A reader of `docs/releasing.md` can set the reviewer approval and the registry setting and release a package without other documents.

## Assumptions

- The registry accepts a direct publish from a trusted publisher that allows it; a maintainer changes that setting for each package (a step outside the repository, recorded in `docs/releasing.md`).
- The `npm-publish` environment's required reviewers are set by an administrator of the repository; nothing in the repository can set them.
- Not in scope: the automatic engine-follow lane, a change to the after-release verification, or the release gate.
