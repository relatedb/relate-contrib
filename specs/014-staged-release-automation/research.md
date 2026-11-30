# Research: Staged Release and After-Release Reconcile

**R1. Staging command.** `npm stage publish` packs the current directory (the registry's page documents no tarball argument). The workflow keeps packing with pnpm (which rewrites workspace ranges) and the tarball check, then extracts the tarball to a scratch folder and stages from there, so what is staged is exactly the checked files. Flags: `--access public --provenance` (both documented for the command). Needs npm 11.15.0 or later, which the job already installs (11.15.0 is pinned in the workflow).

**R2. What the command prints.** Undocumented, including any stage identifier. `stage-publish.ts` records the command's full output in the run summary and prints the package's registry page with the instruction to open its "Staged Packages" tab. Open item, to be settled by the first real release.

**R3. Expiry.** Undocumented. The seven-day tracking comment (FR-012) is the guard against a stage waiting unnoticed; it does not assume an expiry.

**R4. Credentials.** The staging credential is the trusted publisher already used (OIDC, `id-token: write`, environment `npm-publish`); the registry's documentation says short-lived credentials cannot approve or reject, which is the property SC-003 relies on. The trusted publisher must allow staged publishing; this is a registry setting (docs).

**R5. Waiting.** `wait-peers.ts` reads the package's `peerDependencies`, keeps the `@relate/*` ones except the engine (the engine is upstream and is the gate's concern), and polls `fetchVersions` (existing, which tells `unreachable` from `absent`) every 60 seconds (default; `--interval` for tests) up to 180 minutes (`--limit`, and the repository variable `PEER_WAIT_MINUTES` read by the workflow). A version is accepted when `semver.satisfies(v, range)`; the range is the manifest's own explicit window.

**R6. Reconcile inputs.** Tags come from the repository host's tag listing matching `@relate/contrib-*@*`; a tag counts only if its commit is on the main branch (compare API, status `behind` or `identical`). The tag's creation time is its commit's committer date (the tags are lightweight; the API gives no tag date). The seven-day rule uses it; a re-tag does not reset it, which is the safe side.

**R7. Verification.** Provenance: the registry's version document carries `dist.attestations.url`; the attestation bundle's in-toto statement names the source repository in the provenance predicate; the script checks the repository string contains `relatedb/relate-contrib`. Ranges: the published document's `peerDependencies` against the manifest read with `git show <tag>:packages/<folder>/package.json` (the workflow checks out with tags). Install: `npm install <name>@<version>` in a scratch folder (npm resolves the peers), then every entry the published manifest names (`entryTargets`, reused from `check-tarball.ts`) must exist in `node_modules/<name>`.

**R8. Records.** Release: tag name as title, body from `lib/changelog.ts` (the `## <version>` section). Blog issue: label `release-blog`, title `Blog: <name> <version>`, only when the patch is 0; idempotence by looking for an existing issue with that title before creating. Failure issues: through the `report-failure` action in a matrix job (title `Release <tag> failed verification`, label `release-verification`). Tracking issue: one open issue labelled `release-awaiting-approval`, titled `Releases awaiting approval`; a comment per tag naming the tag, once (the script looks for the tag in existing comments).

**R9. Concurrency.** The workflow has a `concurrency` group so only one run goes; hourly cron plus `workflow_dispatch`.
