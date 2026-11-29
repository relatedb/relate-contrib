// A worker the test controls: it answers `init` with `ready`, records every statement it is sent, and answers one only
// when the test says so. It stands in for the real worker where the order of sends and the moment of an answer matter.
import { createClient } from "../../../src/client/client.js";
import type { Client, ClientOptions } from "../../../src/client/types.js";
import type { ClientMessage, WorkerMessage } from "../../../src/worker/protocol.js";

export interface Fake {
  /** The statements the worker was sent, in order, with their request ids. */
  sent: Array<{ id: number; statement: string }>;
  terminated: number;
  /** Answer the request with this id (a write when `write` is true). */
  reply(id: number, write?: boolean): void;
  /** The ids sent and not yet answered. */
  open(): number[];
}

export function fakeClient(over: Partial<ClientOptions> = {}): { client: Client; fake: Fake } {
  let worker: FakeWorker | null = null;
  const fake: Fake = {
    sent: [],
    terminated: 0,
    reply: (id, write = false) => worker?.answer(id, write),
    open: () => fake.sent.filter((s) => !worker?.answered.has(s.id)).map((s) => s.id),
  };
  class FakeWorker {
    onmessage: ((e: MessageEvent<WorkerMessage>) => void) | null = null;
    onerror: ((e: ErrorEvent) => void) | null = null;
    answered = new Set<number>();
    constructor() {
      worker = this;
    }
    private post(m: WorkerMessage): void {
      queueMicrotask(() => this.onmessage?.({ data: m } as MessageEvent<WorkerMessage>));
    }
    postMessage(m: ClientMessage): void {
      if (m.type === "init") this.post({ type: "ready", restored: false, timings: { total: 1 }, engine: "0.0.0" } as WorkerMessage);
      else if (m.type === "query") fake.sent.push({ id: m.id, statement: m.statement });
    }
    answer(id: number, write: boolean): void {
      this.answered.add(id);
      const stats = write ? { nodes_created: 1 } : {};
      this.post({ type: "result", id, envelopeText: JSON.stringify({ columns: [], rows: [], error: null, stats }) } as WorkerMessage);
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

export const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

export async function ready(c: Client): Promise<void> {
  for (let i = 0; c.status !== "ready"; i++) {
    if (i > 500) throw new Error("the client did not become ready");
    await new Promise((r) => setTimeout(r, 2));
  }
}
