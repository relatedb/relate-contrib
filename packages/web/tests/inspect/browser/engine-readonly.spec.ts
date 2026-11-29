// What the engine's read-only open does in a real browser (specs/012 research R1). These are the engine behaviours the
// inspect mode relies on; the engine's documentation does not state them, so they are pinned here.
import { expect, test } from "../../application/browser/fixtures.js";
import { openHarness } from "../../application/browser/helpers.js";

declare global {
  interface Window {
    probe: (n: number, m: Record<string, unknown>) => Promise<any>;
    probes: Worker[];
  }
}

async function probes(page: import("@playwright/test").Page, workers = 2): Promise<void> {
  await openHarness(page);
  await page.evaluate((count) => {
    let id = 0;
    window.probes = Array.from({ length: count }, () => new Worker(window.app.probeWorkerUrl, { type: "module" }));
    window.probe = (n, m) =>
      new Promise((resolve) => {
        const mine = ++id;
        const w = window.probes[n];
        const on = (e: MessageEvent): void => {
          if (e.data.id !== mine) return;
          w.removeEventListener("message", on);
          resolve(e.data);
        };
        w.addEventListener("message", on);
        w.postMessage({ id: mine, ...m });
      });
  }, workers);
}

const directories = (page: import("@playwright/test").Page): Promise<string[]> =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    try {
      const dir = await root.getDirectoryHandle("relate");
      const names: string[] = [];
      for await (const [name] of (dir as any).entries()) names.push(name);
      return names;
    } catch {
      return [];
    }
  });

test("a read-only open of a store that does not exist", async ({ page }, info) => {
  await probes(page, 1);
  const opened = await page.evaluate(() => window.probe(0, { op: "open", uri: "opfs://insp-missing", readOnly: true }));
  const after = await directories(page);
  info.annotations.push({ type: "missing", description: JSON.stringify({ opened, after }) });
  console.log("MISSING", JSON.stringify({ opened, after }));
});

test("a read-only open reads a filled store and refuses a write", async ({ page }) => {
  await probes(page, 1);
  const w = await page.evaluate(() => window.probe(0, { op: "open", uri: "opfs://insp-filled" }));
  expect(w.ok).toBe(true);
  await page.evaluate((h) => window.probe(0, { op: "exec", handle: h, statement: "CREATE (:T {x: 1}), (:T {x: 2})" }), w.handle);
  await page.evaluate((h) => window.probe(0, { op: "free", handle: h }), w.handle);
  const r = await page.evaluate(() => window.probe(0, { op: "open", uri: "opfs://insp-filled", readOnly: true }));
  console.log("RO OPEN", JSON.stringify(r));
  expect(r.ok).toBe(true);
  const read = await page.evaluate((h) => window.probe(0, { op: "exec", handle: h, statement: "MATCH (n:T) RETURN count(n) AS c" }), r.handle);
  const write = await page.evaluate((h) => window.probe(0, { op: "exec", handle: h, statement: "CREATE (:T {x: 3})" }), r.handle);
  console.log("RO READ", read.text, "RO WRITE", JSON.stringify(write));
  expect(JSON.parse(read.text).rows[0].c).toBe(2);
});

test("who may hold a store while a read-only holder has it", async ({ page }) => {
  await probes(page, 2);
  const w = await page.evaluate(() => window.probe(0, { op: "open", uri: "opfs://insp-held" }));
  await page.evaluate((h) => window.probe(0, { op: "exec", handle: h, statement: "CREATE (:T {x: 1})" }), w.handle);
  // a writable holder, then a read-only open from another worker
  const roWhileWritable = await page.evaluate(() => window.probe(1, { op: "open", uri: "opfs://insp-held", readOnly: true }));
  console.log("RO WHILE WRITABLE", JSON.stringify(roWhileWritable));
  await page.evaluate((h) => window.probe(0, { op: "free", handle: h }), w.handle);
  // a read-only holder, then a read-only open and a writable open from another worker
  const ro = await page.evaluate(() => window.probe(0, { op: "open", uri: "opfs://insp-held", readOnly: true }));
  const roAgain = await page.evaluate(() => window.probe(1, { op: "open", uri: "opfs://insp-held", readOnly: true }));
  const rwWhileRo = await page.evaluate(() => window.probe(1, { op: "open", uri: "opfs://insp-held" }));
  console.log("RO WHILE RO", JSON.stringify(roAgain), "RW WHILE RO", JSON.stringify(rwWhileRo));
  await page.evaluate((h) => window.probe(0, { op: "free", handle: h }), ro.handle);
  const rwAfter = await page.evaluate(() => window.probe(1, { op: "open", uri: "opfs://insp-held" }));
  console.log("RW AFTER RO FREED", JSON.stringify(rwAfter));
  expect(rwAfter.ok).toBe(true);
});
