// covers-insp: FR-001, FR-002, FR-003, FR-004, FR-005, FR-007, FR-008, FR-009, FR-012, FR-013
import { describe, expect, it } from "vitest";
import { validateInspect } from "../../../src/client/inspect.js";
import { diagnosticMessage } from "../../../src/client/diagnostic.js";
import { FailureCounter } from "../../../src/client/failure.js";
import { StorageLockedError } from "../../../src/worker/engine.js";
import { initInspect, type InspectHooks } from "../../../src/worker/inspect/init.js";
import type { WorkerMessage } from "../../../src/worker/protocol.js";
import { realEngine } from "../../application/unit/helpers.js";

describe("the option", () => {
  it("accepts the two kinds of store name and defaults to waiting", () => {
    expect(validateInspect({ store: "app-notes" })).toEqual({ store: "app-notes", whenLocked: "wait" });
    expect(validateInspect({ store: "rel-site_1", whenLocked: "fail" })).toEqual({ store: "rel-site_1", whenLocked: "fail" });
  });

  it("throws, naming the rule, for anything else", () => {
    for (const store of ["notes", "app-", "app-no way", "rel-", "tmp-x", `app-${"x".repeat(61)}`, 3, undefined]) {
      expect(() => validateInspect({ store: store as never }), String(store)).toThrow(/app-<name> or rel-<id>/);
    }
    expect(() => validateInspect({ store: "app-x", whenLocked: "memory" as never })).toThrow(/"wait" or "fail"/);
    expect(() => validateInspect(null as never)).toThrow(/object/);
  });
});

/** A start-up against hooks that stand in for the origin-private file system. */
async function start(over: InspectHooks & { whenLocked?: "wait" | "fail" } = {}, store = "app-notes") {
  const messages: WorkerMessage[] = [];
  const opened: string[] = [];
  const engine = await realEngine();
  const result = await initInspect({ store, whenLocked: over.whenLocked ?? "wait" }, "unused", (m) => messages.push(m), {
    load: async () => {},
    hasStorage: async () => true,
    directories: async () => ["app-notes", "rel-site"],
    open: async (name) => {
      opened.push(name);
      return engine;
    },
    sleep: async () => {},
    waits: () => [1, 1],
    ...over,
  });
  return { result, messages, opened, engine };
}

describe("the worker's start-up", () => {
  it("opens the store read-only, reports durable storage and ready, and runs no statement of its own", async () => {
    const { result, messages, engine } = await start();
    expect(result).toBe(engine);
    expect(messages.map((m) => m.type)).toEqual(["storage", "ready"]);
    expect(messages[0]).toMatchObject({ kind: "durable" });
    expect(messages[1]).toMatchObject({ restored: true });
  });

  it("does not open a store that is not in the directory listing, and says so", async () => {
    const { result, messages, opened } = await start({}, "app-ghost");
    expect(result).toBeNull();
    expect(opened).toEqual([]);
    expect(messages).toEqual([{ type: "init-failed", reason: "store-missing", message: expect.stringContaining("app-ghost") }]);
  });

  it("reports the engine's answer for a directory with no store as store-missing", async () => {
    const { messages } = await start({
      open: async () => {
        throw new Error("storage error: read-only open requires an existing WAL");
      },
    });
    expect(messages.at(-1)).toMatchObject({ type: "init-failed", reason: "store-missing" });
  });

  it("fails with unavailable when the browser has no storage, before looking for the store", async () => {
    const { result, messages, opened } = await start({ hasStorage: async () => false });
    expect(result).toBeNull();
    expect(opened).toEqual([]);
    expect(messages).toEqual([{ type: "init-failed", reason: "unavailable", message: expect.any(String) }]);
  });

  it("fails with store-unreadable for any other open error", async () => {
    const { messages } = await start({
      open: async () => {
        throw new Error("something else");
      },
    });
    expect(messages.at(-1)).toMatchObject({ reason: "store-unreadable", message: "something else" });
  });

  it("retries a held store, then fails with store-locked when told to fail", async () => {
    let tries = 0;
    const { result, messages } = await start({
      whenLocked: "fail",
      open: async () => {
        tries++;
        throw new StorageLockedError("storage locked: opfs://app-notes");
      },
    });
    expect(result).toBeNull();
    expect(tries).toBe(3); // the first try and two waits
    expect(messages).toEqual([{ type: "init-failed", reason: "store-locked", message: expect.any(String) }]);
  });

  it("waits for a held store, saying so, and opens it once it is free", async () => {
    let tries = 0;
    const engine = await realEngine();
    const { result, messages } = await start({
      open: async () => {
        if (++tries < 6) throw new StorageLockedError("storage locked");
        return engine;
      },
    });
    expect(result).toBe(engine);
    expect(messages.map((m) => m.type)).toEqual(["storage", "storage", "ready"]);
    expect(messages[0]).toMatchObject({ kind: "waiting", reason: "locked" });
    expect(messages[1]).toMatchObject({ kind: "durable" });
  });

  it("answers a write with the engine's refusal only when the engine is read-only; this module never asks for one", async () => {
    const source = (await import("node:fs")).readFileSync(new URL("../../../src/worker/inspect/init.ts", import.meta.url), "utf8");
    // nothing that seeds, migrates, resets or writes the catalog is imported
    for (const word of ["lifecycle", "seed", "migrate", "openCatalog", "Catalog(", "reset("]) expect(source, word).not.toMatch(new RegExp(`from "[^"]*${word.replace("(", "")}`));
    expect(source).not.toMatch(/\.reset\(|\.execute\(/);
  });
});

describe("the failures", () => {
  it("store-missing and store-locked are final: not counted and not retried", () => {
    const counter = new FailureCounter();
    expect(counter.attemptFailed("store-missing")).toBe("give-up");
    expect(counter.attemptFailed("store-locked")).toBe("give-up");
    expect(counter.failures).toBe(0);
  });

  it("have their own wording for an inspect client, and the application wording is unchanged for the rest", () => {
    const missing = { reason: "store-missing", failures: 0, engineError: null };
    expect(diagnosticMessage(missing, undefined, "inspect")).toMatch(/nothing to inspect/);
    expect(diagnosticMessage({ reason: "store-unreadable", failures: 0, engineError: "x" }, undefined, "inspect")).not.toMatch(/resetApplication/);
    expect(diagnosticMessage({ reason: "store-unreadable", failures: 0, engineError: "x" }, undefined, null)).toMatch(/resetApplication/);
    expect(diagnosticMessage({ reason: "trap", failures: 3, engineError: null })).toMatch(/after 3 attempts/);
  });
});
