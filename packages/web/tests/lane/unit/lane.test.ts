// covers-lane: FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../../src/client/types.js";
import { fakeClient, ready, settle, type Fake } from "./fake-worker.js";

let c: Client | null = null;
afterEach(() => {
  c?.destroy();
  c = null;
});

async function start(over = {}): Promise<{ client: Client; fake: Fake }> {
  const made = fakeClient(over);
  c = made.client;
  await ready(made.client);
  return made;
}

/** A call the test does not wait for: its rejection when the client is destroyed at the end is not a failure. */
function quiet(call: Promise<unknown> | { result: Promise<unknown> }): void {
  ("result" in call ? call.result : call).catch(() => undefined);
}

const statements = (f: Fake): string[] => f.sent.map((s) => s.statement);

describe("the option", () => {
  it("defaults to normal, accepts the two values, and rejects any other before anything is sent", async () => {
    const { client, fake } = await start();
    quiet(client.query("A"));
    quiet(client.query("B", null, { priority: "normal" }));
    await settle();
    expect(statements(fake)).toEqual(["A", "B"]);
    await expect(client.query("C", null, { priority: "urgent" as never })).rejects.toThrow(/priority must be/);
    expect(() => client.run("D", null, { priority: 3 as never })).toThrow(/priority must be/);
    await settle();
    expect(statements(fake)).toEqual(["A", "B"]);
  });
});

describe("the lane", () => {
  it("sends a low statement at once when nothing else is in flight", async () => {
    const { client, fake } = await start();
    quiet(client.query("L", null, { priority: "low" }));
    await settle();
    expect(statements(fake)).toEqual(["L"]);
  });

  it("holds a low statement while a normal one is in flight, and sends it when that one is answered", async () => {
    const { client, fake } = await start();
    quiet(client.query("N"));
    quiet(client.query("L", null, { priority: "low" }));
    await settle();
    expect(statements(fake)).toEqual(["N"]);
    fake.reply(fake.sent[0]!.id);
    await settle();
    expect(statements(fake)).toEqual(["N", "L"]);
  });

  it("sends a normal statement ahead of every held low one, and keeps the low ones in order", async () => {
    const { client, fake } = await start();
    quiet(client.query("first", null, { priority: "low" })); // goes out at once: nothing else is in flight
    quiet(client.query("L1", null, { priority: "low" }));
    quiet(client.query("L2", null, { priority: "low" }));
    quiet(client.query("L3", null, { priority: "low" }));
    await settle();
    expect(statements(fake)).toEqual(["first"]);
    quiet(client.query("N"));
    await settle();
    expect(statements(fake)).toEqual(["first", "N"]); // a running statement is not interrupted, and N is sent at once
    fake.reply(1);
    await settle();
    expect(statements(fake)).toEqual(["first", "N"]); // N is still in flight, so no low statement goes
    fake.reply(2);
    await settle();
    expect(statements(fake)).toEqual(["first", "N", "L1"]);
    fake.reply(3);
    await settle();
    fake.reply(4);
    await settle();
    expect(statements(fake)).toEqual(["first", "N", "L1", "L2", "L3"]);
  });

  it("sends low statements one at a time", async () => {
    const { client, fake } = await start();
    quiet(client.query("L1", null, { priority: "low" }));
    quiet(client.query("L2", null, { priority: "low" }));
    await settle();
    expect(fake.open()).toHaveLength(1);
  });

  it("yields to a normal call that is still waiting for the client to be ready", async () => {
    const made = fakeClient();
    c = made.client;
    // both calls are made before the client is ready; the normal one is made last
    const low = made.client.query("L", null, { priority: "low" });
    const normal = made.client.query("N");
    await ready(made.client);
    await settle();
    expect(statements(made.fake)).toEqual(["N"]);
    made.fake.reply(1);
    await normal;
    await settle();
    expect(statements(made.fake)).toEqual(["N", "L"]);
    made.fake.reply(2);
    await low;
  });

  it("counts a subscription's re-run as a normal statement", async () => {
    const { client, fake } = await start();
    const updates: unknown[] = [];
    client.subscribe("MATCH (n) RETURN n", null, (u) => updates.push(u));
    await settle();
    const sub = fake.sent.length;
    expect(sub).toBeGreaterThan(0);
    quiet(client.query("L", null, { priority: "low" }));
    await settle();
    expect(statements(fake)).not.toContain("L");
    for (const id of fake.open()) fake.reply(id);
    await settle();
    expect(statements(fake)).toContain("L");
  });
});

describe("a low statement is a statement", () => {
  it("emits the statement event with its priority, and normal statements say normal", async () => {
    const { client, fake } = await start();
    const events: Array<{ statement: string; priority: string; origin: string }> = [];
    client.on("statement", (e) => events.push(e));
    quiet(client.query("N"));
    quiet(client.query("L", null, { priority: "low" }));
    await settle();
    fake.reply(1);
    await settle();
    fake.reply(2);
    await settle();
    expect(events.map((e) => [e.statement, e.origin, e.priority])).toEqual([
      ["N", "query", "normal"],
      ["L", "query", "low"],
    ]);
  });

  it("moves the revision when it writes", async () => {
    const { client, fake } = await start();
    const before = client.revision;
    const done = client.query("CREATE (:T)", null, { priority: "low" });
    await settle();
    fake.reply(1, true);
    await done;
    expect(client.revision).toBe(before + 1);
  });

  it("starts a run's timeout when it is sent, not while it is held", async () => {
    const { client, fake } = await start();
    quiet(client.query("N"));
    const run = client.run("L", null, { priority: "low", timeoutMs: 30 });
    await new Promise((r) => setTimeout(r, 80)); // longer than the timeout, but the statement is still held
    expect(fake.terminated).toBe(0);
    fake.reply(1);
    await settle();
    expect(statements(fake)).toEqual(["N", "L"]);
    fake.reply(2);
    await expect(run.result).resolves.toBeTruthy();
  });

  it("starts a query's timeout when it is sent", async () => {
    const { client, fake } = await start();
    quiet(client.query("N"));
    const low = client.query("L", null, { priority: "low", timeoutMs: 30 });
    low.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 80));
    expect(fake.terminated).toBe(0);
    fake.reply(1);
    await settle();
    await expect(low).rejects.toMatchObject({ reason: "timeout" });
    expect(fake.terminated).toBe(1);
  });

  it("stops a held run without replacing the instance, and without sending it", async () => {
    const { client, fake } = await start();
    quiet(client.query("N"));
    const run = client.run("L", null, { priority: "low" });
    run.result.catch(() => undefined);
    await settle();
    run.stop();
    await expect(run.result).rejects.toMatchObject({ reason: "stopped" });
    fake.reply(1);
    await settle();
    expect(statements(fake)).toEqual(["N"]);
    expect(fake.terminated).toBe(0);
  });

  it("stops a run that was already sent as it does a normal one: the instance is replaced", async () => {
    const { client, fake } = await start();
    const run = client.run("L", null, { priority: "low" });
    run.result.catch(() => undefined);
    await settle();
    expect(statements(fake)).toEqual(["L"]);
    run.stop();
    await expect(run.result).rejects.toMatchObject({ reason: "stopped" });
    expect(fake.terminated).toBe(1);
  });
});

describe("failures", () => {
  it("rejects held low statements when the instance is replaced, as it rejects pending ones", async () => {
    const { client, fake } = await start();
    const normal = client.query("N");
    normal.catch(() => undefined);
    const low = client.query("L", null, { priority: "low" });
    low.catch(() => undefined);
    await settle();
    const run = client.run("R", null, { timeoutMs: 20 }); // times out, replacing the instance
    run.result.catch(() => undefined);
    await expect(run.result).rejects.toMatchObject({ reason: "timeout" });
    await expect(normal).rejects.toMatchObject({ reason: "lost" });
    await expect(low).rejects.toMatchObject({ reason: "lost" });
    expect(fake.terminated).toBeGreaterThan(0);
  });

  it("rejects held low statements when the client is destroyed", async () => {
    const { client } = await start();
    quiet(client.query("N"));
    const low = client.query("L", null, { priority: "low" });
    await settle();
    client.destroy();
    await expect(low).rejects.toMatchObject({ reason: "lost" });
  });
});

describe("nothing else changes", () => {
  it("a client that never uses the option sends its statements at once and in order", async () => {
    const { client, fake } = await start();
    quiet(client.query("A"));
    quiet(client.run("B"));
    quiet(client.query("C"));
    await settle();
    expect(statements(fake)).toEqual(["A", "B", "C"]);
  });
});
