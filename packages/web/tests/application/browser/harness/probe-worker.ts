// A bare engine in a worker, for tests that look at what the engine itself does (specs/012 research): open a store
// writable or read-only, run a statement, free it. Nothing of the core is involved.
import init, { RelateDb } from "@relate/relate-wasm";
import engineUrl from "@relate/relate-wasm/relate_bg.wasm?url";

const dbs = new Map<number, RelateDb>();
let next = 0;
const ready = init({ module_or_path: engineUrl });
const text = (e: unknown): string => (e instanceof Error ? e.message : String(e));

(self as unknown as { onmessage: (e: MessageEvent) => void }).onmessage = async (e: MessageEvent) => {
  const m = e.data as { id: number; op: string; uri?: string; readOnly?: boolean; handle?: number; statement?: string };
  await ready;
  const reply = (body: object): void => (self as unknown as Worker).postMessage({ id: m.id, ...body });
  try {
    if (m.op === "open") {
      const db = await RelateDb.open(m.uri!, m.readOnly);
      dbs.set(++next, db);
      reply({ ok: true, handle: next });
    } else if (m.op === "exec") {
      reply({ ok: true, text: dbs.get(m.handle!)!.execute(m.statement!, null) });
    } else if (m.op === "free") {
      dbs.get(m.handle!)?.free();
      dbs.delete(m.handle!);
      reply({ ok: true });
    }
  } catch (err) {
    reply({ ok: false, error: text(err) });
  }
};
