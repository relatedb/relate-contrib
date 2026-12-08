# Implementation Plan: Direct Publish

Implements the 2026-12-08 amendment of ADR-013 (see [spec.md](spec.md)). It changes the release tooling only; no package code.

- `scripts/release/publish-package.ts` (new): `publishPackage({ tarball, name, version, npm?, summaryFile? })` runs `npm publish <tarball> --access public --provenance` (the tool is injectable, like `stage-publish.ts`), writes the summary (FR-002, FR-005, FR-006) and returns the exit status. A tag, `--tag`, or a token is never passed.
- `.github/workflows/release.yml`: the `publish` job's "Pack and stage" step becomes "Pack and publish" and calls it; the final report step says the version is public; header comments describe the direct flow. The job already runs in `npm-publish` and already holds `id-token: write`; nothing else changes.
- `scripts/release/after-release.ts`: the seven-day comment text (FR-008). `scripts/release/wait-peers.ts`: its give-up message no longer tells the reader to approve a staged release.
- `scripts/release/stage-publish.ts` and its test: unchanged (kept for the engine-follow lane).
- Specs/014: requirements FR-001, FR-002, FR-014, FR-015 and SC-001, SC-003 are marked superseded for the release workflow; the tests that cover them stay and still pass (the script is kept).
- `docs/releasing.md`: the later-release steps, the settings (reviewers on `npm-publish`, the registry's allowed actions), the after-release text, the first-staged-release notes kept as history.
- Trace: `scripts/release/trace/check-trace-direct.ts` and `test:direct-trace` (tag `covers-dp:`), run by `release-checks` with `--static` and by `test:traces-all`.

## Constitution check

The change adds no dependency and no package code, adds a test for each requirement, and leaves the release gate and the tag rules as they are. The one security change, removing the registry's two-factor approval, is replaced by a recorded reviewer approval after the checks and the gate (ADR-013 amendment, rejected alternatives).
