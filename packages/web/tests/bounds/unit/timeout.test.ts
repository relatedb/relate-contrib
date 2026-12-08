// covers-bnd: FR-001, FR-002, FR-003, FR-004, FR-005, FR-006
import { afterEach, describe, expect, it } from "vitest";
import { GraphError } from "../../../src/errors.js";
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

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const outcome = (p: Promise<unknown>): Promise<string> => p.then(() => "resolved", (e: GraphError) => e.reason);

describe("run with timeoutMs: null", () => {
  it("is not ended by the visitor timeout, and the worker is not replaced", async () => {
    const { client, fake } = await start({ visitorTimeoutMs: 30 });
    const run = client.run("LONG", null, { timeoutMs: null });
    await settle();
    await wait(90);
    fake.reply(fake.sent[0]!.id);
    expect(await outcome(run.result)).toBe("resolved");
    expect(fake.terminated).toBe(0);
  });

  it("ends as a timeout when the option is omitted, as today", async () => {
    const { client, fake } = await start({ visitorTimeoutMs: 30 });
    const run = client.run("LONG");
    expect(await outcome(run.result)).toBe("timeout");
    expect(fake.terminated).toBe(1);
  });

  it("can still be stopped", async () => {
    const { client } = await start({ visitorTimeoutMs: 30 });
    const run = client.run("LONG", null, { timeoutMs: null });
    await settle();
    run.stop();
    expect(await outcome(run.result)).toBe("stopped");
  });
});

describe("the other values", () => {
  it("query with null is the same as omitting the option: it has no timeout", async () => {
    const { client, fake } = await start({ visitorTimeoutMs: 20 });
    const q = client.query("Q", null, { timeoutMs: null });
    await settle();
    await wait(70);
    fake.reply(fake.sent[0]!.id);
    expect(await outcome(q)).toBe("resolved");
    expect(fake.terminated).toBe(0);
  });

  it("a number keeps its meaning, including 0, and the visitor-timeout option still applies to an omitted value", async () => {
    const { client } = await start({ visitorTimeoutMs: 25 });
    expect(await outcome(client.query("Z", null, { timeoutMs: 0 }))).toBe("timeout");
    await ready(client);
    expect(await outcome(client.run("V").result)).toBe("timeout");
  });

  it("rejects a value that is neither a number nor null before anything is sent", async () => {
    const { client, fake } = await start();
    await expect(client.query("A", null, { timeoutMs: "5" as never })).rejects.toThrow(/timeoutMs must be a number or null/);
    expect(() => client.run("B", null, { timeoutMs: {} as never })).toThrow(/timeoutMs must be a number or null/);
    await settle();
    expect(fake.sent).toHaveLength(0);
  });
});
