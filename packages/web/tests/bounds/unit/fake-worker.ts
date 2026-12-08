// A worker the test controls: it answers `init` with `ready`, records every statement it is sent, and answers one only
// when the test says so, with the fields the test gives. It can also trap or fail, as the engine and a browser do.
import { createClient } from "../../../src/client/client.js";
import type { Client, ClientOptions } from "../../../src/client/types.js";
import type { ClientMessage, WorkerMessage } from "../../../src/worker/protocol.js";

export interface Fake {
  sent: Array<{ id: number; statement: string }>;
  terminated: number;
  /** Answer the request with this id: a write when `write` is true, with these extra envelope fields. */
  reply(id: number, write?: boolean, extra?: Record<string, unknown>): void;
  /** The engine traps while running the request with this id. */
  trap(id: number): void;
  /** The worker script fails, as a browser reports it. */
  crash(): void;
  /** The worker ran a statement by itself (the client's own work): `n` writes, with these records. */
  internal(writes: number, records: Array<{ statement: string; write: boolean }> | null): void;
}

export function fakeClient(over: Partial<ClientOptions> = {}): { client: Client; fake: Fake } {
  let worker: FakeWorker | null = null;
  const fake: Fake = {
    sent: [],
    terminated: 0,
    reply: (id, write = false, extra = {}) => worker?.answer(id, write, extra),
    trap: (id) => worker?.post({ type: "error", id, reason: "trap", message: "trapped" } as WorkerMessage),
    crash: () => worker?.onerror?.({ message: "the worker failed" } as ErrorEvent),
    internal: (writes, records) =>
      worker?.post({
        type: "statements",
        writes,
        records: records?.map((r) => ({ ms: null, error: null, stats: r.write ? { nodes_created: 1 } : {}, ...r })) ?? null,
      } as unknown as WorkerMessage),
  };
  class FakeWorker {
    onmessage: ((e: MessageEvent<WorkerMessage>) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    constructor() {
      worker = this;
    }
    post(m: WorkerMessage): void {
      queueMicrotask(() => this.onmessage?.({ data: m } as MessageEvent<WorkerMessage>));
    }
    postMessage(m: ClientMessage): void {
      if (m.type === "init") this.post({ type: "ready", restored: false, timings: { total: 1 }, engine: "0.0.0" } as WorkerMessage);
      else if (m.type === "query") fake.sent.push({ id: m.id, statement: m.statement });
    }
    answer(id: number, write: boolean, extra: Record<string, unknown>): void {
      const stats = write ? { nodes_created: 1 } : {};
      this.post({ type: "result", id, envelopeText: JSON.stringify({ columns: [], rows: [], error: null, stats, ...extra }) } as WorkerMessage);
    }
    terminate(): void {
      fake.terminated++;
    }
  }
  (globalThis as Record<string, unknown>).location = new URL("http://localhost/");
  const client = createClient({
    engineUrl: "http://localhost/engine.wasm",
    graph: { document: { version: 1, nodes: [], links: [] } },
    navigation: "client-routing",
    workerFactory: () => new FakeWorker() as unknown as Worker,
    ...over,
  });
  return { client, fake };
}

export async function ready(c: Client): Promise<Client> {
  for (let i = 0; c.status !== "ready"; i++) {
    if (i > 500 || c.status === "failed") throw new Error(`the client did not become ready (${c.status})`);
    await new Promise((r) => setTimeout(r, 2));
  }
  return c;
}

export const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
