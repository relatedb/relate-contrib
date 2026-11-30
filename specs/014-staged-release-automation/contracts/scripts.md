# Script contracts

All run with `tsx scripts/release/<name>.ts`; the testable function is exported and the command line is a thin `main()`.

**wait-peers.ts** `--package <name> [--registry <url>] [--interval <s>] [--limit <min>]` — exit 0 when every `@relate/*` peer (not the engine) of the package is on the registry at an accepted version; exit 1 at the limit with a message naming each peer, range and versions seen. An unreachable registry is "not yet". No peers: exit 0 at once.

**stage-publish.ts** `--tarball <path> --package <name> --version <v> [--npm <command>]` — extracts the tarball, runs `<npm> stage publish --access public --provenance` in it, appends the output and the registry page address to `$GITHUB_STEP_SUMMARY`; exit 0 on success, the command's code on failure (the summary then says nothing was published).

**after-release.ts** `[--repo <owner/name>] [--registry <url>] [--now <iso>] [--dry-run] [--json]` — the reconcile: for each tag on main with a public version and no Release, verify, then create the Release and, for patch 0, the blog issue; collect failures; comment on the tracking issue for tags older than seven days with no public version. Prints `{"created":[…],"failures":[{"tag","title","body"}],"awaiting":[…]}`; exit 0 unless the host or registry could not be asked at all.
