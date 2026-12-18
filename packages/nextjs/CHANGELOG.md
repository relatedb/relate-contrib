# @relate/contrib-nextjs

## 0.1.8

### Patch Changes

- f54eabd: The package page on npm is now generated: a short description, the install command with the peer dependencies, a minimal example, the supported versions and links to the documentation, the examples, the changelog and the issue form. The long guide moved to the documentation site.
- d3bccfa: Support Relate 1.7.0: the `@relate/relate-wasm` peer range is now `>=1.3.0 <1.8.0`, and the tests run against 1.7.0.

## 0.1.7

### Patch Changes

- 9a8d8eb: Support the engine 1.6.0: the `@relate/relate-wasm` peer range is now `>=1.3.0 <1.7.0`, and the tests run against 1.6.0.

## 0.1.6

### Patch Changes

- 2ec8d79: Supports engine 1.5.0.

## 0.1.5

### Patch Changes

- f1355d7: Supports engine 1.4.0.

## 0.1.4

### Patch Changes

- a8b8052: Supports engine 1.3.0; engine 1.2.0 is no longer supported (its trap classifier and empty-WAL-segment bug are fixed in 1.3.0).

## 0.1.3

### Patch Changes

- 363e230: A graph file the build did not publish is answered 404 without evaluating the graph; under `cacheComponents` it could answer 500 (relatedb/relate-contrib#12).

## 0.1.2

### Patch Changes

- Published by the corrected release workflow, which builds the package before packing it. 0.1.1 of the core was published without its build output; this version replaces it. No change to the package.

## 0.1.1

### Patch Changes

- First release through the automated release workflow, with provenance. No change to the package.
