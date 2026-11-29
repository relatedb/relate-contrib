// covers-insp: FR-004, FR-008, FR-009, FR-010, FR-011, FR-012, SC-002, SC-003
import { expect, test } from "../../application/browser/fixtures.js";
import { count, diagnostic, openHarness, seed, waitStatus } from "../../application/browser/helpers.js";
import { fillApplication, inspectClient, snapshot } from "./helpers.js";

test("a store that does not exist fails with store-missing and creates nothing", async ({ page }) => {
  await openHarness(page);
  const before = await snapshot(page);
  expect(await inspectClient(page, { store: "app-nothing" })).toBe("failed");
  expect(await diagnostic(page)).toMatchObject({ reason: "store-missing", failures: 0 });
  expect(await page.evaluate(() => window.client!.failureMessage())).toMatch(/nothing to inspect/);
  expect(await snapshot(page)).toEqual(before);
  // an answer a repeat cannot change is not retried: the status stays failed and no attempt is counted
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.client!.status)).toBe("failed");
});

test("a directory with no store in it is reported as missing too", async ({ page }) => {
  await openHarness(page);
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await (await root.getDirectoryHandle("relate", { create: true })).getDirectoryHandle("app-hollow", { create: true });
  });
  expect(await inspectClient(page, { store: "app-hollow" })).toBe("failed");
  expect(await diagnostic(page)).toMatchObject({ reason: "store-missing" });
});

test("a store another tab holds is waited for, and read once it is released", async ({ page }) => {
  await fillApplication(page, "busy");
  const owner = await page.context().newPage();
  await openHarness(owner);
  await owner.evaluate(([s]) => void window.app.make({ name: "busy", version: 1, seed: s } as never), [seed] as const);
  await waitStatus(owner, "ready");

  await openHarness(page);
  await page.evaluate(() => void window.app.inspect({ store: "app-busy" }));
  await page.waitForFunction(() => window.client!.storage.reason === "locked", undefined, { timeout: 30_000 });
  expect(await page.evaluate(() => window.client!.storage)).toMatchObject({ kind: "waiting", reason: "locked" });
  expect(await page.evaluate(() => window.client!.status)).toBe("loading");

  await owner.evaluate(() => window.client!.destroy());
  await page.waitForFunction(() => window.client!.status === "ready", undefined, { timeout: 60_000 });
  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
  expect(await page.evaluate(() => window.client!.storage.kind)).toBe("durable");
});

test("whenLocked fail gives up after the bounded retry with store-locked", async ({ page }) => {
  await fillApplication(page, "locked");
  const owner = await page.context().newPage();
  await openHarness(owner);
  await owner.evaluate(([s]) => void window.app.make({ name: "locked", version: 1, seed: s } as never), [seed] as const);
  await waitStatus(owner, "ready");

  await openHarness(page);
  expect(await inspectClient(page, { store: "app-locked", whenLocked: "fail" })).toBe("failed");
  expect(await diagnostic(page)).toMatchObject({ reason: "store-locked", failures: 0 });
  expect(await page.evaluate(() => window.client!.failureMessage())).toMatch(/another tab/);
});

test("a browser with no storage fails with unavailable", async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => void window.app.inspect({ store: "app-any" }, { workerFactory: window.app.noStoreWorker() }));
  await page.waitForFunction(() => window.client!.status === "failed", undefined, { timeout: 60_000 });
  expect(await diagnostic(page)).toMatchObject({ reason: "unavailable" });
});

test("every call that would change the graph is refused, and nothing changes", async ({ page }) => {
  await fillApplication(page, "refuse");
  await openHarness(page);
  expect(await inspectClient(page, { store: "app-refuse" })).toBe("ready");
  const before = await snapshot(page);
  const answers = await page.evaluate(async () => {
    const c = window.client!;
    const doc = { version: 1, nodes: [{ id: "x", labels: ["T"] }], links: [] };
    const ask = async (call: () => Promise<unknown>): Promise<string> => {
      try {
        await call();
        return "resolved";
      } catch (e) {
        return (e as Error).message;
      }
    };
    return {
      addScoped: await ask(() => c.addScoped(doc, "s")),
      dropScope: await ask(() => c.dropScope("s")),
      reset: await ask(() => c.resetApplication()),
      import: await ask(() => c.importApplication({} as never)),
      export: await ask(() => c.exportApplication()),
      dropAll: await ask(() => c.dropAllScopes()),
    };
  });
  for (const key of ["addScoped", "dropScope", "reset", "import"] as const) expect(answers[key], key).toMatch(/read-only/);
  expect(answers.export).toMatch(/created with `application`/);
  expect(answers.dropAll).toBe("resolved");
  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
  expect(await snapshot(page)).toEqual(before);
});

test("the store is released when the page is hidden and read again when it is restored", async ({ page }) => {
  await fillApplication(page, "leave");
  await openHarness(page);
  expect(await inspectClient(page, { store: "app-leave" })).toBe("ready");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  // while it is released, an owner can take the store at once
  const owner = await page.context().newPage();
  await openHarness(owner);
  await owner.evaluate(([s]) => void window.app.make({ name: "leave", version: 1, seed: s } as never), [seed] as const);
  await waitStatus(owner, "ready");
  await owner.evaluate(() => window.client!.destroy());
  await owner.close();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await page.waitForFunction(() => window.client!.status === "ready", undefined, { timeout: 60_000 });
  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
});
