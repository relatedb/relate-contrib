# Implementation Plan: Open a Stored Graph Read-Only, As It Is

**Branch**: `read-only-inspect` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/012-read-only-inspect/spec.md`

## Summary

Implement the 2026-11-28 amendment of ADR-009 in `@relate/contrib-web`: an `inspect: { store, whenLocked? }` source for `createClient`. The worker opens the store with the engine's read-only open, never calls the lifecycle or the catalog, and reports `ready`. The page side is a small support class beside `ApplicationSupport`, a new init message field, two new failure reasons, and refusals for the calls that would change a graph. Planning measured the engine's read-only open in three browsers ([research.md](research.md)) and found two things the ADR left open: opening a store that does not exist fails but **creates its directory**, so the worker must check the directory first; and the engine allows no second holder of any kind, a read-only holder included, so two inspectors of one store conflict.

## Technical Context

**Language/Version**: TypeScript (ESM), as the core; Node 24 for unit tests.

**Primary Dependencies**: none new. The engine is `@relate/relate-wasm` (peer, supported 1.3.0 to 1.4.x); `RelateDb.open(uri, readOnly)` exists in 1.4.0's types.

**Storage**: the origin-private file system, read-only; the catalog is not touched.

**Testing**: Vitest in Node for the pure parts (option validation, failure classification, refusals, the worker's start-up with a fake store); Playwright in Chromium, Firefox and WebKit for everything that needs a real store, locks and the real worker (SC-001 to SC-004); an engine-assumptions canary pins the read-only behaviours the mode uses.

**Target Platform**: the browser (worker and page), Node for unit tests.

**Project Type**: a change to one library package; no new package.

**Performance Goals**: inspect is no slower to ready than application mode on a restored store (SC-004), measured once per browser and labelled.

**Constraints**: no existing name, option, event, message result or timing changes (FR-013); every existing test passes unchanged (SC-005); adapters untouched.

**Scale/Scope**: about 120 lines in the worker and engine wrapper, 90 on the page (support class, client wiring), types and docs; tests.

## Constitution Check

- **I. Decisions Before Code**: implements ADR-009's accepted 2026-11-28 amendment. Two details differ from it (`whenLocked: "fail"` in place of `"memory"`; the entry's state is read with `listGraphs`, not `client.info`); both are amended into the ADR as part of this work, so the ADR and the code agree.
- **II. Core First, Thin Adapters**: core only; adapters pass options through.
- **III. The Page Works Without the Graph**: nothing is read at first render; the client fails with a diagnostic and the page continues.
- **IV. Faults Are Contained**: all work is in the worker; a trap replaces it and the replacement reopens read-only; the final failures are not retried.
- **V. Specified Behavior Is Tested and Measured**: every FR has a tagged test (`covers-insp:`); the open time is measured and labelled.
- **VI. The Engine Stays Upstream**: the engine's read-only open is used as shipped; its behaviours (creates a directory on a missing store; exclusive) are pinned in the canary and worked around in the worker, not patched. Both are worth raising upstream.

No violations.

## Project Structure

```text
specs/012-read-only-inspect/   spec.md, plan.md, research.md, data-model.md, contracts/client-api.md, quickstart.md, tasks.md
packages/web/src/client/
  inspect.ts      (new)  validation of the option, the storage holder, page hide and restore
  client.ts              the third source; refusals; info.readOnly; no retry of final failures
  types.ts               + InspectOptions, ClientOptions.inspect, Diagnostic reasons
packages/web/src/worker/
  inspect/init.ts (new)  start-up of an inspect session
  engine.ts              + readOnly in Engine.store
  protocol.ts            + InspectInit, init.inspect, two failure reasons
  worker.ts              route init to inspect
packages/web/tests/inspect/{unit,browser,trace}/
packages/web/README.md   the option
```

**Structure Decision**: the worker's inspect start-up is its own module, with none of the lifecycle's imports, so "never seeds, migrates or writes the catalog" holds by construction and is checkable by what the module imports.
