// covers-bnd: FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014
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

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const quiet = (p: Promise<unknown> | { result: Promise<unknown> }): void => void ("result" in p ? p.result : p).catch(() => undefined);
const sent = (f: Fake): string[] => f.sent.map((s) => s.statement);

describe("the option", () => {
  it("accepts a positive finite number with a low statement and rejects every other value before anything is sent", async () => {
    const { client, fake } = await start();
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, "10" as never]) {
      await expect(client.query("A", null, { priority: "low", maxWaitMs: bad })).rejects.toThrow(/maxWaitMs must be a positive, finite number/);
    }
    await settle();
    expect(fake.sent).toHaveLength(0);
    quiet(client.query("OK", null, { priority: "low", maxWaitMs: 1000 }));
    await settle();
    expect(sent(fake)).toEqual(["OK"]);
  });

  it("is rejected with a statement that is not low", async () => {
    const { client, fake } = await start();
    await expect(client.query("A", null, { maxWaitMs: 50 })).rejects.toThrow(/applies only with priority/);
    expect(() => client.run("B", null, { priority: "normal", maxWaitMs: 50 })).toThrow(/applies only with priority/);
    await settle();
    expect(fake.sent).toHaveLength(0);
  });
});

describe("promotion", () => {
  it("sends a held low statement once it has waited, ahead of a normal one that arrives later", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    quiet(client.query("LOW", null, { priority: "low", maxWaitMs: 30 }));
    await settle();
    expect(sent(fake)).toEqual(["N0"]);
    await wait(60);
    expect(sent(fake)).toEqual(["N0", "LOW"]);
    quiet(client.query("N1"));
    await settle();
    expect(sent(fake)).toEqual(["N0", "LOW", "N1"]);
  });

  it("without the option, the same statement stays held while normal statements keep arriving", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    quiet(client.query("LOW", null, { priority: "low" }));
    await wait(60);
    expect(sent(fake)).toEqual(["N0"]);
  });

  it("does not interrupt the statement that is running: the worker is not replaced", async () => {
    const { client, fake } = await start();
    quiet(client.query("RUNNING"));
    quiet(client.query("LOW", null, { priority: "low", maxWaitMs: 20 }));
    await wait(50);
    expect(fake.terminated).toBe(0);
    expect(fake.sent.map((s) => s.statement)).toContain("RUNNING");
  });

  it("is per statement: a short bound sends its statement and leaves an earlier unbounded one held", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    quiet(client.query("FIRST", null, { priority: "low" }));
    quiet(client.query("SECOND", null, { priority: "low", maxWaitMs: 25 }));
    await wait(60);
    expect(sent(fake)).toEqual(["N0", "SECOND"]);
  });

  it("keeps reporting priority low on the event", async () => {
    const { client, fake, events } = await start();
    quiet(client.query("N0"));
    const low = client.query("LOW", null, { priority: "low", maxWaitMs: 20 });
    await wait(50);
    fake.reply(fake.sent[0]!.id);
    fake.reply(fake.sent[1]!.id);
    await low;
    await settle();
    expect(events.find((e) => e.statement === "LOW")?.priority).toBe("low");
  });

  it("counts a promoted run's timeout from when it is sent", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    const run = client.run("LOW", null, { priority: "low", maxWaitMs: 60, timeoutMs: 40 });
    run.result.catch(() => undefined);
    await wait(85); // 85 ms after the call: past the timeout if it counted from the call, before it if it counts from the send at ~60
    expect(fake.terminated).toBe(0);
    await wait(60);
    expect(fake.terminated).toBe(1);
  });
});

describe("clearing the bound", () => {
  it("stop on a held run, and destroy, leave nothing to be sent later", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    const run = client.run("HELD", null, { priority: "low", maxWaitMs: 25 });
    run.result.catch(() => undefined);
    await settle();
    run.stop();
    await wait(60);
    expect(sent(fake)).toEqual(["N0"]);
    quiet(client.query("HELD2", null, { priority: "low", maxWaitMs: 25 }));
    client.destroy();
    await wait(60);
    expect(sent(fake)).toEqual(["N0"]);
  });

  it("a worker replacement rejects held statements and sends none by their bound", async () => {
    const { client, fake } = await start();
    quiet(client.query("N0"));
    const held = client.query("HELD", null, { priority: "low", maxWaitMs: 40 });
    const lost = held.then(() => "resolved", (e) => (e as { reason: string }).reason);
    await settle();
    fake.crash();
    expect(await lost).toBe("lost");
    await ready(client);
    const before = fake.sent.length;
    await wait(80);
    expect(fake.sent.length).toBe(before);
  });
});
