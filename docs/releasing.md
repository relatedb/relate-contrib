# Releasing the packages

For maintainers. The decisions behind this are in ADR-013 (the release process) and RFC-009 (the problem); how the checks and
workflows are built is in `specs/010-release-workflows/` and, for the after-release workflow, `specs/014-staged-release-automation/`; the direct publish, which replaced staging as the way a tag releases a package, is in `specs/017-direct-publish/` (ADR-013, amendment 2026-12-08).

Seven packages are released from this repository, each under the `@relate` scope, which belongs to Neo4j:
`@relate/contrib-web` (the core), `-astro`, `-nextjs`, `-observable`, `-sveltekit`, `-react-admin` and `-phaser`.
Each has its own version. A move to 1.0 is the maintainers' judgement for each package; nothing here checks for it.

## The order

The core, `@relate/contrib-web`, goes first. Every other package peers on it, and the release gate refuses a package whose peers are
not yet on the registry. They all also need Relate, `@relate/relate-wasm`, to be on the registry. The other six can follow in any order.

## Before any release: run the checks

```sh
pnpm release:check-publishable --release --package <name>   # the package is fit to publish (private removed, license, repository, ...)
pnpm release:check-engine-range                             # relate-wasm ranges agree with the supported Relate version
pnpm release:check-readmes                                  # each package's README equals the one generated from its manifest and docs/ (`pnpm docs:generate` rewrites them)
pnpm release:plan --all --rehearsal                         # what would be published, in order, with each gate verdict
pnpm -r build
pnpm run test:units && pnpm run test:packages-all && pnpm run test:traces-all
```

A rehearsal on the host runs the same: start the **release** workflow by hand from the Actions tab with a package name, or `all`.
It uses no registry credential and publishes nothing.

## The first release of a new package, by hand

All seven packages were first published by hand, at 0.1.0 on 2026-11-23. The registry configures a package's trusted publisher only on a package that already exists, so any package added later needs the same first step by an administrator of the `@relate` scope:

1. In a release change, remove `"private": true` from the package's manifest, set its version, and make sure `pnpm release:check-publishable --release --package <name>` and the checks above pass. Merge it to the main branch.
2. Build and pack it: `pnpm -r build`, then `pnpm --filter <name> pack`. Packing rewrites workspace ranges in the tarball. Look inside (`tar -tzf`): only the build output, the README and the LICENSE, real peer ranges, the license `Apache-2.0`.
3. Publish it with two-factor authentication: `npm publish <tarball> --access public`.
4. On the registry, add the package's trusted publisher: this repository (`relatedb/relate-contrib`), the workflow file `release.yml`, and the environment `npm-publish`.
5. Tag the published commit, `<name>@<version>`. The workflow refuses that tag with `version-exists`, which is correct.

The release workflow refuses any package that is not yet on the registry and says that its first release is by hand.

## Every later release: a version tag

1. Record the changes (`pnpm changeset`), merge them, and merge the "version packages" change the tooling proposes. That raises each package's version and writes its changelog.
2. On the main branch, create the tag `<package name>@<version>`, for example `@relate/contrib-web@0.1.1`. Only the main branch's history may carry such a tag (see the settings below).
3. The **release** workflow resolves the tag, builds, runs the package's unit and clean-install package checks, then (in a real run) **waits** for the package's `@relate` peers to be public, checks that the `full` workflow passed on this exact commit (it runs the browser, conformance and traceability checks, so wait for it on `main` before tagging), and runs the gate.
4. If `PUBLISHING_ENABLED` is `true`, the **publish** job then waits for a **reviewer's approval** of the `npm-publish` environment, given in GitHub (the run's page shows "Review deployments"). Once approved it **publishes** the tarball directly, with provenance and the registry's trusted publishing; the version is public when the job ends. No token is stored anywhere, and the workflow's short-lived credential exists only inside that job. If no reviewer approves, nothing is published; a reviewer who rejects it ends the run, and a version that failed to publish needs a new version and a new tag.
5. The **after-release** workflow (hourly, or run it by hand) finds the public version and records it: see "After a release".

One tag releases one package. Push the tag of the core and the tags of its dependents together: each dependent's run waits for the core to be public, which happens when the core's publish job ends (after its reviewer's approval). The wait polls once a minute for up to 180 minutes (set the repository variable `PEER_WAIT_MINUTES` to change it). If it gives up, the run fails and names the peer; release the peer, then re-run the failed run. Push the tags in batches of at most three: GitHub starts no workflow runs when more than three tags arrive in one push. If a batch was larger, no run started; delete those tags from the remote and push them again in smaller batches (nothing had been published).

## After a release

The **after-release** workflow runs hourly and by hand. Approval happens at the registry, outside this repository, so nothing can start the workflow at that moment; it looks instead. For each version tag on `main` whose version is public and that has no GitHub Release it:

1. verifies the published package against the repository at the tag: the provenance names this repository, the published peer and relate-wasm ranges equal the manifest's, a clean install holds every entry point, and the changelog has an entry for the version;
2. opens a blog issue (label `release-blog`) when the version's patch number is 0, then
3. creates the GitHub Release, named by the tag, from the package's changelog entry.

A failed check opens an issue titled `Release <tag> failed verification` (label `release-verification`), or comments on the open one, and creates no Release; the next run tries again. A tag whose version is still not public seven days after the tag gets one comment on the issue `Releases awaiting approval` (label `release-awaiting-approval`): the reviewer's approval was not given, or the run failed. A run that finds nothing to do changes nothing.

A run that newly verified one or more versions then starts the **docs** workflow once for each, with the package and tag (the `docs` job of `after-release`, which has only `actions: write`). The documentation is not part of the release gate: it never blocks or reverses a release, and its failures are tracked on their own issue (see "The documentation site").

## The documentation site

The **docs** workflow builds the site in `docs-site/` and publishes it to GitHub Pages. It runs when the site's source or a package's `docs/` directory changes on `main`, when the after-release workflow dispatches it for a newly verified version, and by hand. It assembles each package's sections from the release tags (the newest release and the newest of the previous minor), restores the last good sections from the cache so that a section that fails to assemble keeps its previous version, and builds with the base path `/<repository name>/`.

A failed run, or a section that failed to assemble, opens an issue titled `The documentation site did not publish cleanly` (label `docs-publish`), or comments on the open one. Nothing about a package release waits on it.

Issues are routed by the issue forms (`.github/ISSUE_TEMPLATE/`, a bug report and a feature request, each requiring a package and a version). The **label-package** workflow applies `pkg:<name>` from the package chosen in the form; it reads the issue's text only as data and matches it against the fixed list of packages.

## Staged publishing, kept for a later lane

The first releases (2026-12-03, five packages; 2026-12-08, the core) were **staged**: the registry held each version privately until a maintainer approved it with two-factor authentication (`npm stage approve <stage-id>`, or the package's "Staged Packages" tab). That second approval, outside the repository, was dropped on 2026-12-08 for the reviewer's approval above. `scripts/release/stage-publish.ts` and the registry's staged-publishing permission (`--allow-stage-publish`) are kept for a lane that proposes releases without a person's tag, such as an automatic release that follows each upstream Relate release; there the registry approval would be the only human step. The release workflow does not call them. What the staged releases showed about the registry:

- The staging step prints the tarball details, the provenance statement's transparency-log link and one line, `package <name>@<version> has been staged with tag latest`. It does not print a stage identifier. Find it with `npm stage list <package>` or on the package's "Staged Packages" page, and approve there.
- A package can sit in the registry's review after approval before it is public (nextjs did). The after-release workflow only acts on public versions, so run it by hand once the last version is public rather than waiting for the hourly run.

Open items: whether an unapproved stage expires (the registry does not document it, and nothing has yet been left unapproved long enough to show), and a printed stage identifier, which the staging command does not offer.

## Settings that are not files

An administrator of the repository sets these on GitHub and on the registry. Nothing in the repository can set them.

- **Branch protection on `main`**: pull requests with review, the required checks passing (the `release-checks` workflow and the existing ones), no force pushes.
- **A tag ruleset on the pattern `@relate/contrib-*@*`**: only an administrator may create these tags, and a tag may only be created on a commit that is on the main branch.
- **Environment `npm-publish`**: no secrets, and **required reviewers** (Settings, Environments, `npm-publish`, Required reviewers; add the maintainers who may release, and consider turning off "Allow administrators to bypass"). The package's trusted publisher names it. The `publish` job, and only it, runs in it.
- **Who approves**: the required reviewers of `npm-publish`. Their approval, after the checks and the gate, is the last step before a package becomes public. It is recorded with the run.
- **Environment `engine-release-approval`**: required reviewers (see below).
- **Repository variable `PUBLISHING_ENABLED`**: `true` once the first releases are done and the maintainers want tag pushes to publish. Unset or any other value makes every run a rehearsal.
- **Each package's trusted publisher on the registry**: repository `relatedb/relate-contrib`, workflow `release.yml`, environment `npm-publish`, and **direct publishing allowed**, which the release workflow needs (the package's trusted-publisher page, its allowed actions; a configuration made only for staging, `--allow-stage-publish`, does not allow it, and the publish then fails with the registry's message). Staged publishing may stay allowed for the later lane. Added after a package's first release (above); change it for each package once.
- **GitHub Pages**: Settings, Pages, Source "GitHub Actions". The first run of the docs workflow creates the `github-pages` environment; its default rule (deploy from `main`) is right. The site is then at `https://relatedb.github.io/relate-contrib/`.
- **The repository's own details** (once the site is live): its description, topics and homepage URL point at the site (ADR-014 2.7).
- **Repository variable `PEER_WAIT_MINUTES`** (optional): how long a dependent's release waits for its peers; 180 if unset.

## Every Relate release is tested

Relate is released from its own repository. When it publishes a release, the **engine-release** workflow runs against it, started by a
`repository_dispatch` event of type `engine-release` with the version in its payload, or, if that event is missed, by an hourly look at the
registry that finds Relate releases not yet tested. Each Relate release is tested once; its result is recorded as the tag `engine-tested/<version>`.

The run installs that Relate release, builds every package, and runs every package's unit tests, its relate-wasm assumptions (canary) tests, the conformance checks and the drift check. The work is split into parallel jobs, one per package's unit checks, one per package and browser, and one for the drift check; a collect job joins their results. If a job produces no result (it timed out or was cancelled), the collect job fails naming it, the release stays untested, and the next hourly look tries again.

- **If everything passes**, the run waits at the **engine-release-approval** environment. When a reviewer approves, it raises the newest supported Relate version in each package's relate-wasm range and opens a pull request with a recorded change for each and the updated lockfile. Merging it and tagging the packages is an ordinary release.
- **A result is recorded once per Relate release**: the tag `engine-tested/<version>` is created when the legs have all reported, whether they passed or not, and a tested release is not tested again. After fixing a defect in the lane or in a test (not in a package), delete that tag from the remote (`git push origin --delete engine-tested/<version>`) and start the workflow by hand with the version; otherwise the run finds nothing to test. Check the collected results, not the run's colour: a run can finish green with failing legs, because the issue and the proposal are what report them.
- **If anything fails**, an issue titled `Engine release <version> breaks packages` is opened (or commented on, if one is open) naming the Relate release and the failing tests. No range changes, so installed packages keep working with Relate releases already supported.

Relate's release job should send the dispatch event when it publishes: from Relate's repository, `gh api repos/relatedb/relate-contrib/dispatches -f event_type=engine-release -f 'client_payload[version]=<version>'` with a token that may do so. Until it does, the hourly look finds each release within the hour.

The workspace builds and tests on the Relate release that the catalog entry (`@relate/relate-wasm` in `pnpm-workspace.yaml`) names, installed from the registry. There is no vendored copy: the repository's old Relate submodule was removed once Relate was published. To try unreleased Relate work, build Relate from its own repository and link it into a checkout by hand.
