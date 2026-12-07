// covers-bnd: FR-015, SC-003
// SC-003: the existing suites pass unchanged (run by `test:units`); this file pins what they rely on, that a client using
// neither option behaves as before.
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../../src/client/types.js";
import { fakeClient, ready, settle } from "./fake-worker.js";

let c: Client | null = null;
afterEach(() => {
  c?.destroy();
  c = null;
});

describe("a client that uses neither option", () => {
  it("holds a low statement for as long as normal statements keep arriving, and sends the same messages", async () => {
    const { client, fake } = fakeClient();
    c = client;
    await ready(client);
    client.query("N").catch(() => undefined);
    client.query("LOW", null, { priority: "low" }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 40));
    expect(fake.sent.map((s) => s.statement)).toEqual(["N"]);
  });

  it("a run with no options still has the visitor timeout", async () => {
    const { client, fake } = fakeClient({ visitorTimeoutMs: 20 });
    c = client;
    await ready(client);
    const run = client.run("LONG");
    const reason = await run.result.then(() => "resolved", (e: { reason: string }) => e.reason);
    expect(reason).toBe("timeout");
    expect(fake.terminated).toBe(1);
    await settle();
  });
});
