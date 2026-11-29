// covers-insp: FR-001, FR-002, FR-003, FR-005, FR-006, FR-007, FR-013, SC-001, SC-002
import { expect, test } from "../../application/browser/fixtures.js";
import { count, openHarness } from "../../application/browser/helpers.js";
import { fillApplication, fillCache, inspectClient, snapshot, writeCatalog } from "./helpers.js";

test("an application store opens read-only, reads what is stored and refuses a write", async ({ page }) => {
  await fillApplication(page, "notes");
  const before = await snapshot(page);
  await openHarness(page);
  expect(await inspectClient(page, { store: "app-notes" })).toBe("ready");

  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
  expect(await page.evaluate(() => window.client!.info)).toMatchObject({ name: "app-notes", kind: "application", readOnly: true });
  expect(await page.evaluate(() => window.client!.info!.engine)).toMatch(/^\d+\.\d+\.\d+/);
  expect(await page.evaluate(() => window.client!.storage.kind)).toBe("durable");

  // a write through query and through run is answered with the engine's error, not thrown, and changes nothing
  const refused = await page.evaluate(async () => {
    const a = await window.client!.query("CREATE (:Note {text: 'three'})");
    const b = await window.client!.run("MATCH (n:Note) DELETE n").result;
    return [a.error, b.error];
  });
  expect(refused[0]).toMatch(/read-only/i);
  expect(refused[1]).toMatch(/read-only/i);
  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
  expect(await page.evaluate(() => window.client!.revision)).toBe(0);

  await page.evaluate(() => window.client!.destroy());
  await page.waitForTimeout(500);
  expect(await snapshot(page)).toEqual(before);
});

test("the owner finds the data and the catalog entry as before the inspection", async ({ page }) => {
  await fillApplication(page, "owner");
  const before = await snapshot(page);
  await openHarness(page);
  expect(await inspectClient(page, { store: "app-owner" })).toBe("ready");
  await page.evaluate(() => window.client!.destroy());

  await openHarness(page);
  await page.evaluate(([s]) => void window.app.make({ name: "owner", version: 1, seed: s } as never), [{ version: 1, nodes: [], links: [] }] as const);
  await page.waitForFunction(() => window.client!.status === "ready", undefined, { timeout: 60_000 });
  expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c")).toBe(2);
  expect(await snapshot(page)).toEqual(before);
});

test("a content cache store opens the same way", async ({ page }) => {
  await fillCache(page, "insp-cache");
  const before = await snapshot(page);
  await openHarness(page);
  expect(await inspectClient(page, { store: "rel-insp-cache" })).toBe("ready");
  expect(await count(page, "MATCH (n:T) RETURN count(n) AS c")).toBe(2);
  expect(await page.evaluate(() => window.client!.info)).toMatchObject({ name: "rel-insp-cache", kind: "cache", readOnly: true });
  await page.evaluate(() => window.client!.destroy());
  await page.waitForTimeout(500);
  expect(await snapshot(page)).toEqual(before);
});

test("a store the owner would refuse opens as it is, and its entry is not changed", async ({ page }) => {
  await fillApplication(page, "newer");
  const catalog = JSON.parse((await snapshot(page)).catalog!) as { format: number; graphs: Record<string, Record<string, unknown>> };
  const states: Array<[string, Record<string, unknown>]> = [
    ["newer", { version: 9 }],
    ["interrupted-seed", { state: "seeding" }],
    ["interrupted-import", { state: "importing" }],
  ];
  for (const [label, change] of states) {
    await openHarness(page);
    const entry = { ...catalog.graphs["app-newer"]!, ...change };
    await writeCatalog(page, JSON.stringify({ ...catalog, graphs: { "app-newer": entry } }));
    const before = await snapshot(page);
    expect(await inspectClient(page, { store: "app-newer" }), label).toBe("ready");
    expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c"), label).toBe(2);
    await page.evaluate(() => window.client!.destroy());
    await page.waitForTimeout(500);
    expect(await snapshot(page), label).toEqual(before);
  }
});

test("a store with data and no catalog entry, and a catalog that cannot be read, still open", async ({ page }) => {
  await fillApplication(page, "unlisted");
  for (const text of [JSON.stringify({ format: 1, graphs: {} }), "this is not json"]) {
    await openHarness(page);
    await writeCatalog(page, text);
    const before = await snapshot(page);
    expect(await inspectClient(page, { store: "app-unlisted" }), text).toBe("ready");
    expect(await count(page, "MATCH (n:Note) RETURN count(n) AS c"), text).toBe(2);
    await page.evaluate(() => window.client!.destroy());
    await page.waitForTimeout(500);
    expect(await snapshot(page), text).toEqual(before);
  }
});

test("an invalid option throws at creation, and the three sources exclude each other", async ({ page }) => {
  await openHarness(page);
  const errors = await page.evaluate(() => {
    const make = (o: Record<string, unknown>): string => {
      try {
        window.app.core.createClient({ engineUrl: window.app.engineUrl, navigation: "client-routing", ...o } as never).destroy();
        return "no error";
      } catch (e) {
        return (e as Error).message;
      }
    };
    const doc = { document: { version: 1, nodes: [], links: [] } };
    return {
      badName: make({ inspect: { store: "notes" } }),
      badChars: make({ inspect: { store: "app-no way" } }),
      badWhen: make({ inspect: { store: "app-x", whenLocked: "memory" } }),
      both: make({ inspect: { store: "app-x" }, graph: doc }),
      withApp: make({ inspect: { store: "app-x" }, application: { name: "x", version: 1, seed: doc.document } }),
      none: make({}),
    };
  });
  expect(errors.badName).toMatch(/app-<name> or rel-<id>/);
  expect(errors.badChars).toMatch(/app-<name> or rel-<id>/);
  expect(errors.badWhen).toMatch(/"wait" or "fail"/);
  expect(errors.both).toMatch(/exactly one of/);
  expect(errors.withApp).toMatch(/exactly one of/);
  expect(errors.none).toMatch(/exactly one of/);
});

test("the statement event and subscriptions work on an inspect client, and a client without inspect is not read-only", async ({ page }) => {
  await fillApplication(page, "events");
  await openHarness(page);
  await page.evaluate(() => {
    (window as any).seen = [];
    const client = window.app.inspect({ store: "app-events" });
    client.on("statement", (e: any) => (window as any).seen.push([e.origin, e.write, e.error !== null]));
  });
  await page.waitForFunction(() => window.client!.status === "ready", undefined, { timeout: 60_000 });
  const updates = await page.evaluate(async () => {
    const seen: number[] = [];
    window.client!.subscribe("MATCH (n:Note) RETURN count(n) AS c", null, (u: any) => {
      if (u.status === "ready" && u.rows) seen.push(u.rows[0]!.c);
    });
    await window.client!.query("CREATE (:Note)");
    await new Promise((r) => setTimeout(r, 300));
    return seen;
  });
  expect(updates.length).toBeGreaterThan(0);
  expect(updates.every((n) => n === 2)).toBe(true);
  expect(await page.evaluate(() => (window as any).seen.at(-1))).toEqual(["query", false, true]);
  await page.evaluate(() => window.client!.destroy());
  await openHarness(page);
  await page.evaluate(([s]) => void window.app.make({ name: "plain", version: 1, seed: s } as never), [{ version: 1, nodes: [], links: [] }] as const);
  await page.waitForFunction(() => window.client!.status === "ready", undefined, { timeout: 60_000 });
  expect(await page.evaluate(() => window.client!.info!.readOnly)).toBe(false);
});
