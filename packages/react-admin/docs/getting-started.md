---
title: "Getting started with @relate/contrib-react-admin"
order: 1
---

## Install

```sh
pnpm add @relate/contrib-react-admin @relate/contrib-web @relate/relate-wasm react-admin
```

`react-admin` (^5) and `@relate/contrib-web` are peer dependencies, used as types only; the package has no runtime dependency.

## Use

```ts
import { createClient } from "@relate/contrib-web";
import { createDataProvider, type Schema } from "@relate/contrib-react-admin";

const schema: Schema = {
  resources: {
    companies: {
      label: "Company",                                   // the node label
      fields: [
        { name: "name", type: "string", sortable: true, filterable: true, searchable: true },
        { name: "founded", type: "number", sortable: true, filterable: true },
      ],
    },
    people: {
      label: "Person",
      fields: [{ name: "name", type: "string", sortable: true, filterable: true, searchable: true }],
      references: [{ field: "company", resource: "companies", type: "WORKS_AT" }],   // a person works at one company
    },
  },
};

const client = createClient({ engineUrl, navigation: "client-routing", application: { name: "my-app", version: 1, seed } });
const dataProvider = createDataProvider(client, schema, { onStatement: (statement, params) => console.log(statement, params) });
// <Admin dataProvider={dataProvider}>…</Admin>
```

### The schema

Every resource is declared; a name that is not declared never reaches a statement.

- A **resource** has a node `label`, its `fields` and its `references`. Names, labels and relationship types match
  `[A-Za-z_][A-Za-z0-9_]*`. A malformed schema throws a `SchemaError` when the provider is created, naming the resource and field.
- A **field** has a `type` (`string`, `number` or `boolean`) and the flags `sortable`, `filterable` and `searchable` (a string
  field only). A flag that is not set is false.
- A **reference** names a record field (`field`), the target `resource`, the relationship `type` and its `direction` (`out`, the
  default, or `in`). A reference is many-to-one: a record has at most one relationship of that type, and the field holds the target's
  `id`. A one-to-many view is the same relationship read from the other side, which is `getManyReference`.
- `id` is on every resource without being declared: a string, sortable and filterable. It is the node's `id` property (ADR-002),
  never the engine's own ids. `create` generates one with `crypto.randomUUID()` when the data has none.

A record is the node's declared properties (`null` for one the node does not have), its `id`, and each reference field holding the
target's `id` (or `null`).

### The uniqueness constraint

The engine does not keep `id` unique on its own. The provider makes one uniqueness constraint per resource label before its
first statement (`CREATE CONSTRAINT … IF NOT EXISTS`, named `rel_<Label>_id`), exported as `ensureSchema(client, schema)` for a
caller who wants the cost at startup. The constraint also owns an index on `id`, so lookups by `id` need nothing else.

- Do **not** create your own index on `id` for a resource. A plain index on the same property stops the constraint from being made,
  and with the core's application mode that means leaving `id` out of its `indexes` option.
- A store that already holds two nodes with the same `id` fails `ensureSchema` with a 400 that names the resource; remove the
  duplicates and the next call tries again.
