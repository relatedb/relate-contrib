---
"@relate/contrib-web": patch
---

Add a low-priority lane for statements: `query` and `run` accept `priority: "low"`, which holds the statement until the page has nothing else in flight or waiting (ADR-001 amendment 2026-11-28). The `statement` event gains a `priority` field.
