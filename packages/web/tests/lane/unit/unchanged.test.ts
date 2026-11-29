// covers-lane: FR-012, SC-003
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../../src/client/types.js";
import { fakeClient, ready, settle } from "./fake-worker.js";

let c: Client | null = null;
afterEach(() => {
  c?.destroy();
  c = null;
});

describe("a client that never uses the option", () => {
  it("sends the worker the same query message as before: no priority field, whatever the statement", async () => {
    const made = fakeClient();
    c = made.client;
    const sent: Array<Record<string, unknown>> = [];
    await ready(made.client);
    const post = (made.client as unknown as { worker: { postMessage: (m: Record<string, unknown>) => void } }).worker;
    const original = post.postMessage.bind(post);
    post.postMessage = (m) => {
      sent.push(m);
      original(m);
    };
    void made.client.query("A").catch(() => undefined);
    await settle();
    made.fake.reply(1);
    void made.client.query("B", null, { priority: "low" }).catch(() => undefined);
    await settle();
    expect(sent.map((m) => Object.keys(m).sort())).toEqual([
      ["id", "paramsJson", "statement", "type"],
      ["id", "paramsJson", "statement", "type"],
    ]);
  });
});
