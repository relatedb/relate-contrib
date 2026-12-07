// covers-attr: FR-014, FR-015, SC-005
// SC-005: the existing suites pass unchanged (run by `test:units`); this file pins what they rely on, that a client using none of the new fields behaves as before.
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../../src/client/types.js";
import { fakeClient, ready, settle } from "./fake-worker.js";

let c: Client | null = null;
afterEach(() => {
  c?.destroy();
  c = null;
});

describe("a client that uses none of it", () => {
  it("sends the worker the same messages and builds no statement payload without a listener", async () => {
    const { client, fake } = fakeClient();
    c = client;
    await ready(client);
    const q = client.query("RETURN 1");
    await settle();
    fake.reply(fake.sent[0]!.id);
    const r = await q;
    expect(Object.keys(r).sort()).toEqual(["columns", "error", "generation", "id", "revision", "rows", "stats"]);
    expect(fake.sent).toHaveLength(1);
  });

  it("works for a low-priority statement", async () => {
    const { client, fake } = fakeClient();
    c = client;
    await ready(client);
    const q = client.query("RETURN 1", null, { priority: "low", label: "bg" });
    await settle();
    fake.reply(fake.sent[0]!.id, true);
    const r = await q;
    expect([typeof r.id, r.revision]).toEqual(["string", 1]);
  });
});
