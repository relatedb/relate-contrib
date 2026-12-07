// covers-attr: FR-006, FR-007, FR-008, FR-009, SC-002
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../../src/client/types.js";
import type { StatementEvent } from "../../../src/client/statements.js";
import { fakeClient, ready, settle, type Fake } from "./fake-worker.js";

let c: Client | null = null;
afterEach(() => {
  c?.destroy();
  c = null;
});

async function start(): Promise<{ client: Client; fake: Fake; events: StatementEvent[] }> {
  const made = fakeClient();
  c = made.client;
  const events: StatementEvent[] = [];
  made.client.on("statement", (e) => events.push(e));
  await ready(made.client);
  return { ...made, events };
}

describe("revision and generation", () => {
  it("a read reports the revision it read, a write the revision including itself, on the result and on the event", async () => {
    const { client, fake, events } = await start();
    const g = client.generation;
    const read = client.query("READ");
    await settle();
    fake.reply(fake.sent[0]!.id);
    const r1 = await read;
    const write = client.query("WRITE");
    await settle();
    fake.reply(fake.sent[1]!.id, true);
    const r2 = await write;
    await settle();
    expect([r1.revision, r1.generation]).toEqual([0, g]);
    expect([r2.revision, r2.generation]).toEqual([1, g]);
    const ev = (s: string): StatementEvent => events.find((e) => e.statement === s)!;
    expect([ev("READ").revision, ev("READ").generation]).toEqual([0, g]);
    expect([ev("WRITE").revision, ev("WRITE").generation]).toEqual([1, g]);
  });

  it("a read answered before a later write keeps the earlier revision, whatever client.revision reads by then", async () => {
    const { client, fake } = await start();
    const read = client.query("READ");
    const write = client.query("WRITE");
    await settle();
    fake.reply(fake.sent[0]!.id);
    fake.reply(fake.sent[1]!.id, true);
    const [r, w] = [await read, await write];
    expect(client.revision).toBe(1);
    expect(r.revision).toBe(0);
    expect(w.revision).toBe(1);
  });

  it("equals the number of writes up to and including each statement, in a mixed sequence", async () => {
    const { client, fake } = await start();
    const plan = [false, true, false, true, true, false];
    const calls = plan.map((_, i) => client.query(`S${i}`));
    await settle();
    plan.forEach((w, i) => fake.reply(fake.sent[i]!.id, w));
    const results = await Promise.all(calls);
    let writes = 0;
    results.forEach((r, i) => {
      if (plan[i]) writes++;
      expect(r.revision).toBe(writes);
    });
  });

  it("restarts with a new generation after a replacement, as client.revision does", async () => {
    const { client, fake } = await start();
    const w = client.query("WRITE");
    await settle();
    fake.reply(fake.sent[0]!.id, true);
    expect((await w).revision).toBe(1);
    const lost = client.query("INFLIGHT").catch(() => undefined);
    await settle();
    fake.crash();
    await lost;
    await ready(client);
    const next = client.query("AFTER");
    await settle();
    fake.reply(fake.sent[fake.sent.length - 1]!.id);
    const r = await next;
    expect(r.generation).toBe(client.generation);
    expect(r.generation).toBeGreaterThan(1);
    expect(r.revision).toBe(client.revision);
  });

  it("does not overwrite a field the engine's envelope already uses", async () => {
    const { client, fake } = await start();
    const q = client.query("X");
    await settle();
    fake.reply(fake.sent[0]!.id, false, { id: "from-the-engine", revision: 99 });
    const r = await q;
    expect(r.id).toBe("from-the-engine");
    expect(r.revision).toBe(99);
    expect(r.generation).toBe(client.generation);
  });
});
