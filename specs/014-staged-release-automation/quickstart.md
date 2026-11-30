# Quickstart

```sh
pnpm test:release            # includes the new tests
pnpm test:staged-trace       # every FR and SC of this spec has a passing, tagged test
pnpm exec tsx scripts/release/wait-peers.ts --package @relate/contrib-astro --limit 1   # against the real registry: passes when the core is public
pnpm exec tsx scripts/release/after-release.ts --dry-run --json    # what the reconcile would do now; needs GITHUB_TOKEN and GITHUB_REPOSITORY
```

First real release under this flow: tag a package, approve the staged version at the registry, run `after-release` by hand, and record in `docs/releasing.md` what the staging command printed and whether the stage expired (FR-015).
