// covers-attr: FR-001, FR-002, FR-003, FR-004, FR-005, FR-015, SC-001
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

describe("label", () => {
  it("is accepted as a string, defaults to none, and is rejected before anything is sent when it is not a string", async () => {
    const { client, fake } = await start();
    const ok = client.query("A", null, { label: "devtools" });
    await settle();
    fake.reply(fake.sent[0]!.id);
    await ok;
    await expect(client.query("B", null, { label: 3 as never })).rejects.toThrow(/label must be a string/);
    expect(() => client.run("C", null, { label: {} as never })).toThrow(/label must be a string/);
    await settle();
    expect(fake.sent.map((s) => s.statement)).toEqual(["A"]);
  });
});

describe("id", () => {
  it("is unique per statement, and the event, the result and run's id agree", async () => {
    const { client, fake, events } = await start();
    const q = client.query("RETURN 1", null, { label: "tool" });
    const r = client.run("RETURN 2");
    await settle();
    fake.reply(fake.sent[0]!.id);
    fake.reply(fake.sent[1]!.id);
    const [qr, rr] = [await q, await r.result];
    await settle();
    expect(qr.id).not.toBe(rr.id);
    expect(r.id).toBe(rr.id);
    const byStatement = Object.fromEntries(events.filter((e) => e.origin !== "internal").map((e) => [e.statement, e]));
    expect(byStatement["RETURN 1"]).toMatchObject({ id: qr.id, label: "tool" });
    expect(byStatement["RETURN 2"]).toMatchObject({ id: rr.id, label: null });
  });

  it("tells two identical statements apart by label, so a tool recovers exactly its own", async () => {
    const { client, fake, events } = await start();
    const a = client.query("MATCH (n) RETURN n", null, { label: "devtools" });
    const b = client.query("MATCH (n) RETURN n");
    await settle();
    for (const s of fake.sent) fake.reply(s.id);
    await Promise.all([a, b]);
    await settle();
    const mine = events.filter((e) => e.label === "devtools");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.id).toBe((await a).id);
    expect(events.filter((e) => e.label === null && e.origin === "query")).toHaveLength(1);
  });

  it("is given to a subscription re-run and to the client's own statements, with no label, and is never reused", async () => {
    const { client, fake, events } = await start();
    client.subscribe("MATCH (n) RETURN count(n) AS c", null, () => undefined);
    await settle();
    fake.reply(fake.sent[0]!.id);
    fake.internal(0, [{ statement: "CREATE INDEX x", write: false }]);
    await settle();
    const ids = events.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(events.filter((e) => e.origin === "subscription" || e.origin === "internal").every((e) => e.label === null)).toBe(true);
    expect(events.some((e) => e.origin === "internal")).toBe(true);
  });

  it("is already known for a run that has not been sent, and for a held low statement", async () => {
    const { client, fake, events } = await start();
    client.query("BUSY");
    const held = client.run("HELD", null, { priority: "low", label: "bg" });
    expect(typeof held.id).toBe("string");
    await settle();
    fake.reply(fake.sent[0]!.id);
    await settle();
    fake.reply(fake.sent[1]!.id);
    const r = await held.result;
    await settle();
    expect(r.id).toBe(held.id);
    expect(events.find((e) => e.statement === "HELD")).toMatchObject({ id: held.id, label: "bg", priority: "low" });
  });
});
