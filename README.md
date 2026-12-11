# relate-contrib

Integrations for [Relate](https://relatedb.ai), an embedded property graph database you query with cypher. Relate runs in the browser as a WebAssembly library; these packages put it into web pages, sites and applications without a server.

**[Read the documentation](https://relatedb.github.io/relate-contrib/)** · [Support matrix](https://relatedb.github.io/relate-contrib/matrix/) · [Examples](https://relatedb.github.io/relate-contrib/examples/)

## What you can build

- **A graph in a page.** Embed a small graph in a page and query it with Cypher: a cookbook, a notebook, a dashboard.
- **A graph for a whole site.** Build one graph from a site's content at build time, ship it to the browser, and use it for navigation and search.
- **A graph for an application.** Keep a durable graph in the visitor's browser, shared by the pages of an application, holding what the visitor writes.

## Packages

All packages are published under the `@relate` scope. Start with the one for your framework; each installs the core web integration (`@relate/contrib-web`) and relate-wasm (`@relate/relate-wasm`) as peers.

| Package | For | Version |
| --- | --- | --- |
| [`@relate/contrib-web`](packages/web) | The core: a worker-hosted graph client for any page. Framework-agnostic. | [![npm](https://img.shields.io/npm/v/@relate/contrib-web)](https://www.npmjs.com/package/@relate/contrib-web) |
| [`@relate/contrib-astro`](packages/astro) | Astro 7 static sites | [![npm](https://img.shields.io/npm/v/@relate/contrib-astro)](https://www.npmjs.com/package/@relate/contrib-astro) |
| [`@relate/contrib-nextjs`](packages/nextjs) | Next.js (app router), static export or Node server | [![npm](https://img.shields.io/npm/v/@relate/contrib-nextjs)](https://www.npmjs.com/package/@relate/contrib-nextjs) |
| [`@relate/contrib-sveltekit`](packages/sveltekit) | SvelteKit 3, static or Node adapter | [![npm](https://img.shields.io/npm/v/@relate/contrib-sveltekit)](https://www.npmjs.com/package/@relate/contrib-sveltekit) |
| [`@relate/contrib-observable`](packages/observable) | Observable Framework | [![npm](https://img.shields.io/npm/v/@relate/contrib-observable)](https://www.npmjs.com/package/@relate/contrib-observable) |
| [`@relate/contrib-react-admin`](packages/react-admin) | A react-admin data provider over an application graph, with no server | [![npm](https://img.shields.io/npm/v/@relate/contrib-react-admin)](https://www.npmjs.com/package/@relate/contrib-react-admin) |
| [`@relate/contrib-phaser`](packages/phaser) | Phaser games that keep their world in the graph (0.x, unstable) | [![npm](https://img.shields.io/npm/v/@relate/contrib-phaser)](https://www.npmjs.com/package/@relate/contrib-phaser) |

Which Relate and framework versions each package supports is in the [support matrix](https://relatedb.github.io/relate-contrib/matrix/). The README of each package is generated from its manifest, so the matrix row there is always current.

## A first look

For Astro:

```sh
npm install @relate/contrib-astro @relate/contrib-web @relate/relate-wasm astro
```

```js
// astro.config.mjs
import relate from "@relate/contrib-astro";
export default defineConfig({
  integrations: [
    relate({
      graphs: { pantry: { source: "./src/data/pantry.json" } },
    }),
  ],
});
```

The getting-started guide for each framework is on the [documentation site](https://relatedb.github.io/relate-contrib/packages/).

## Examples

- [`demos/react-admin`](demos/react-admin): a Vite and React application over an application graph that keeps what the visitor writes.
- Each adapter has a conformance site under its `conformance-site/` directory, the project the core's conformance check runs against.

## Questions and bugs

Open an [issue](https://github.com/relatedb/relate-contrib/issues/new/choose). The forms ask which package and version, and the issue is labelled `pkg:<name>` for you. For the engine itself, see [relatedb/relate](https://github.com/relatedb/relate).

## Contributing

This is a pnpm workspace.

```sh
pnpm install
pnpm -r build
pnpm test:unit     # the core's unit tests
pnpm test:units    # every package's unit tests
```

`CLAUDE.md` lists every test command and the layout. Decisions are recorded before they are built: the problem in an RFC (`design/rfc/`), the decision in an ADR (`design/adr/`), then a specification (`specs/`). Commits and pull requests cite the ADR. Maintainers release with `docs/releasing.md`.

## License

[Apache-2.0](LICENSE). Copyright 2026 Neo4j, Inc.
