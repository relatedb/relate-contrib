// covers-attr: FR-010, FR-011, FR-012, FR-013, SC-003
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

const rejection = async (p: Promise<unknown>): Promise<GraphError> => {
  try {
    await p;
  } catch (e) {
    return e as GraphError;
  }
  throw new Error("it resolved");
};

describe("the cause of a lost statement", () => {
  it("is `stopped` for the statements in flight when a run is stopped; the stopped run keeps `stopped`", async () => {
    const { client, fake } = await start();
    const other = client.query("OTHER");
    const run = client.run("LONG");
    await settle();
    run.stop();
    const lost = await rejection(other);
    expect([lost.reason, lost.cause]).toEqual(["lost", "stopped"]);
    const stopped = await rejection(run.result);
    expect([stopped.reason, stopped.cause]).toEqual(["stopped", undefined]);
    expect(fake.terminated).toBe(1);
  });

  it("is `timeout` for the others when a timeout fires; the timed-out statement keeps `timeout`", async () => {
    const { client } = await start();
    const other = client.query("OTHER");
    const slow = client.query("SLOW", null, { timeoutMs: 20 });
    const [lost, timedOut] = await Promise.all([rejection(other), rejection(slow)]);
    expect([lost.reason, lost.cause]).toEqual(["lost", "timeout"]);
    expect([timedOut.reason, timedOut.cause]).toEqual(["timeout", undefined]);
  });

  it("is `trap` when the engine traps, and `worker-error` when the worker fails", async () => {
    const { client, fake } = await start();
    const a = client.query("A");
    const b = client.query("B");
    await settle();
    fake.trap(fake.sent[0]!.id);
    const [trapped, lost] = await Promise.all([rejection(a), rejection(b)]);
    expect(trapped.reason).toBe("trap");
    expect([lost.reason, lost.cause]).toEqual(["lost", "trap"]);
    await ready(client);
    const d = client.query("D");
    await settle();
    fake.crash();
    const failed = await rejection(d);
    expect([failed.reason, failed.cause]).toEqual(["lost", "worker-error"]);
  });

  it("equals the reason of the `replaced` event for the same replacement", async () => {
    const { client, fake } = await start();
    const seen: string[] = [];
    client.on("replaced", (e) => seen.push(e.reason));
    const p = client.query("P");
    await settle();
    fake.crash();
    const lost = await rejection(p);
    await ready(client);
    expect(seen).toEqual([lost.cause]);
  });

  it("is absent when the client is destroyed, so the reason `lost` alone is unchanged", async () => {
    const { client } = await start();
    const p = client.query("P");
    client.destroy();
    const lost = await rejection(p);
    expect([lost.reason, lost.cause]).toEqual(["lost", undefined]);
  });
});
