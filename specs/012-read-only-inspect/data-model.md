# Data Model: Open a Stored Graph Read-Only

## InspectOptions (page)

| Field | Type | Rule |
|---|---|---|
| `store` | string | Required. A store name as `listGraphs` returns it: `app-<name>` or `rel-<id>`, validated with the catalog's own `splitStoreName` (the name and id rules of ADR-009 and ADR-003). |
| `whenLocked` | `"wait"` \| `"fail"` | Default `"wait"`. |

`createClient` takes exactly one of `graph`, `application` and `inspect`.

## InspectInit (init message, worker)

`{ store: string; whenLocked: "wait" | "fail" }`, carried in `InitMessage.inspect`. When present, `descriptor`, `dataUrl`, `document`, `useStore` and `application` are unused.

## Failure reasons (added)

`store-missing`, `store-locked`. Both are final (not retried). `Diagnostic.reason` and `InitFailReason` gain them; their wording is added to `diagnosticMessage`.

## ClientInfo

Unchanged in shape. `readOnly` is `true` for an inspect client. `name` is the store name; `kind` is `application` for `app-*` and `cache` for `rel-*`.

## State

Status follows the existing machine: `loading` while opening or waiting, `ready`, or `failed` with a diagnostic. There is no migration, seeding or catalog state.
