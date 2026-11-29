// covers-insp: FR-013, SC-005
import { describe, expect, it } from "vitest";
import { createClient } from "../../../src/client/client.js";
import type { ClientMessage } from "../../../src/worker/protocol.js";

/** A worker that records what the client sends and never answers. */
function recorder(): { factory: () => Worker; sent: ClientMessage[] } {
  const sent: ClientMessage[] = [];
  const factory = (): Worker => ({ postMessage: (m: ClientMessage) => sent.push(m), terminate: () => {}, onmessage: null, onerror: null }) as unknown as Worker;
  return { factory, sent };
}

(globalThis as Record<string, unknown>).location = new URL("http://localhost/");

const base = { engineUrl: "http://localhost/engine.wasm", navigation: "client-routing" as const };
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

describe("a client that does not inspect", () => {
  it("sends an init message with no inspect field, for a graph and for an application", async () => {
    const a = recorder();
    const graph = createClient({ ...base, graph: { document: { version: 1, nodes: [], links: [] } }, workerFactory: a.factory });
    const b = recorder();
    const app = createClient({ ...base, application: { name: "x", version: 1, seed: { version: 1, nodes: [], links: [] } }, workerFactory: b.factory });
    await flush();
    for (const sent of [a.sent, b.sent]) {
      const init = sent.find((m) => m.type === "init") as unknown as Record<string, unknown>;
      expect(init, "an init message was sent").toBeDefined();
      expect("inspect" in init).toBe(false);
    }
    graph.destroy();
    app.destroy();
  });

  it("sends an inspect field, and none of the application's, for an inspect client", async () => {
    const r = recorder();
    const client = createClient({ ...base, inspect: { store: "app-x" }, workerFactory: r.factory });
    await flush();
    const init = r.sent.find((m) => m.type === "init") as unknown as Record<string, unknown>;
    expect(init.inspect).toEqual({ store: "app-x", whenLocked: "wait" });
    expect(init.application).toBeUndefined();
    expect(client.info).toBeNull(); // not ready yet: the description is null as for any client
    client.destroy();
  });
});
