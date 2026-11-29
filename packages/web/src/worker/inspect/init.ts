// The start-up of an inspect client in the worker (ADR-009 amendment 2026-11-28, specs/012): open a stored graph read-only, as
// it is. It imports nothing that seeds, migrates, resets or writes the catalog, so it cannot do those things: the engine
// refuses writes itself, and this module never asks for one.
import { WAIT_RETRY_MS } from "../../config.js";
import { listStoreDirectories } from "../../catalog/directory.js";
import { storageAvailable } from "../application/open-store.js";
import { Engine, StorageLockedError } from "../engine.js";
import type { InitFailedMessage, InspectInit, Timings, WorkerMessage } from "../protocol.js";
import { retryWaits } from "../store.js";

const since = (t0: number): number => Math.round((performance.now() - t0) * 10) / 10;
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** What the worker needs to start: seams for tests, which have no origin-private file system. */
export interface InspectHooks {
  load?: () => Promise<void>;
  hasStorage?: () => Promise<boolean>;
  directories?: () => Promise<string[]>;
  open?: (store: string) => Promise<Engine>;
  sleep?: (ms: number) => Promise<void>;
  waits?: () => Iterable<number>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The engine's answer to a read-only open of a directory that holds no store. */
const isMissing = (e: unknown): boolean => /requires an existing WAL/i.test(messageOf(e));

/** Returns the engine to serve with, or null after sending `init-failed`. */
export async function initInspect(
  inspect: InspectInit,
  engineUrl: string,
  send: (m: WorkerMessage) => void,
  hooks: InspectHooks = {},
): Promise<Engine | null> {
  const t0 = performance.now();
  const timings: Timings = { total: 0 };
  const fail = (reason: InitFailedMessage["reason"], message: string): null => {
    send({ type: "init-failed", reason, message });
    return null;
  };
  const sleep = hooks.sleep ?? defaultSleep;

  let t = performance.now();
  await (hooks.load ?? (() => Engine.load(engineUrl)))();
  timings.init = since(t);

  if (!(await (hooks.hasStorage ?? storageAvailable)())) return fail("unavailable", "the browser offers no storage");

  // Opening a store that is not there fails, and leaves an empty directory behind (specs/012 research R2): look first.
  if (!(await (hooks.directories ?? listStoreDirectories)()).includes(inspect.store)) {
    return fail("store-missing", `no stored graph is named ${inspect.store}`);
  }

  const open = hooks.open ?? ((store: string) => Engine.store(store, "", true));
  const attempt = async (): Promise<Engine | "locked" | InitFailedMessage> => {
    try {
      return await open(inspect.store);
    } catch (e) {
      if (e instanceof StorageLockedError) return "locked";
      if (isMissing(e)) return { type: "init-failed", reason: "store-missing", message: `the stored graph ${inspect.store} holds no data to read` };
      return { type: "init-failed", reason: "store-unreadable", message: messageOf(e) };
    }
  };

  t = performance.now();
  let outcome = await attempt();
  for (const wait of hooks.waits ? hooks.waits() : retryWaits()) {
    if (outcome !== "locked") break;
    await sleep(wait);
    outcome = await attempt();
  }
  if (outcome === "locked") {
    if (inspect.whenLocked === "fail") return fail("store-locked", `${inspect.store} is held by another tab`);
    send({ type: "storage", kind: "waiting", reason: "locked" });
    for (;;) {
      await sleep(WAIT_RETRY_MS);
      outcome = await attempt();
      if (outcome !== "locked") break;
    }
  }
  if (typeof outcome === "object" && "type" in outcome) {
    send(outcome);
    return null;
  }
  const engine = outcome as Engine;
  timings.open = since(t);
  timings.restore = timings.open;
  timings.total = since(t0);
  send({ type: "storage", kind: "durable" });
  send({ type: "ready", restored: true, timings });
  return engine;
}
