# Contract: the `inspect` source of `createClient`

```ts
createClient({
  engineUrl,
  navigation: "client-routing" | "multi-page",
  inspect: { store: "app-notes", whenLocked?: "wait" | "fail" },
});
```

- Exactly one of `graph`, `application`, `inspect`; otherwise `createClient` throws `createClient takes exactly one of `graph`, `application` and `inspect``.
- `inspect.store` not matching `app-<name>` or `rel-<id>` (names as in ADR-009 and ADR-003): throws, naming the rule.

## Behaviour

| Situation | Result |
|---|---|
| Store exists, free | `ready`; `client.info = { name, kind, readOnly: true, engine }`; `client.storage.kind = "durable"` |
| Write through `query` / `run` | resolves with the engine's error in `envelope.error`; nothing changes; `statement` event has `write: false` |
| Store does not exist | `failed`, `diagnostic.reason = "store-missing"`; nothing created |
| Store held, `whenLocked: "wait"` | `loading`, `client.storage = { kind: "waiting", reason: "locked" }`, `ready` once released |
| Store held, `whenLocked: "fail"` | after the bounded retry, `failed`, `diagnostic.reason = "store-locked"` |
| No origin-private storage | `failed`, `diagnostic.reason = "unavailable"` |
| Any other open error | `failed`, `diagnostic.reason = "store-unreadable"` |

## Calls refused (reject, change nothing)

`addScoped`, `dropScope`, `resetApplication`, `importApplication`: `Error("this client is read-only (created with `inspect`)")`. `exportApplication`: `Error("exportApplication is for a client created with `application`")` (unchanged text). `dropAllScopes` resolves (it drops nothing).

## Unchanged

`query`, `run`, `subscribe`, `on`, `status`, `generation`, `revision` (stays 0), `retry`, `destroy`, `failureMessage`, `requestPersistence`, `storageEstimate`.

## Lifetime

The client releases its store when the page is hidden or left and starts again when the page is restored from the back-forward cache. While it holds the store, the owning application waits.
