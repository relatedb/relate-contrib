// covers-lane: FR-001, FR-002, FR-003, FR-004, FR-007, FR-013, SC-001, SC-002
import { expect, test } from "../../application/browser/fixtures.js";
import { openHarness, seed, waitStatus } from "../../application/browser/helpers.js";

declare global {
  interface Window {
    order: string[];
  }
}

/** A ready application client whose statements are recorded, in the order they were answered. */
async function recording(page: import("@playwright/test").Page, name: string): Promise<void> {
  await openHarness(page);
  await page.evaluate(
    ([n, s]) => {
      window.order = [];
      const client = window.app.make({ name: n, version: 1, seed: s });
      client.on("statement", (e: any) => {
        if (e.origin !== "internal") window.order.push(`${e.statement}|${e.priority}`);
      });
    },
    [name, seed] as const,
  );
  await waitStatus(page, "ready");
}

const SLOW = "UNWIND range(1, 150000) AS i RETURN count(i) AS c";

test("a normal statement sent while low statements are queued runs ahead of those not yet sent, and low ones keep their order", async ({ page }) => {
  await recording(page, "lane-order");
  await page.evaluate(async () => {
    const c = window.client!;
    const all = [
      c.query("RETURN 'N0' AS n, 0 AS s", null),
      c.query("RETURN 'L1' AS n", null, { priority: "low" } as never),
      c.query("RETURN 'L2' AS n", null, { priority: "low" } as never),
      c.query("RETURN 'L3' AS n", null, { priority: "low" } as never),
      c.query("RETURN 'N1' AS n", null),
    ];
    await Promise.all(all);
  });
  const order = await page.evaluate(() => window.order);
  const names = order.map((o) => o.match(/'(\w+)'/)![1]);
  expect(names).toEqual(["N0", "N1", "L1", "L2", "L3"]);
  expect(order.filter((o) => o.endsWith("|low"))).toHaveLength(3);
  expect(order.filter((o) => o.endsWith("|normal"))).toHaveLength(2);
});

test("fifty low statements and then a normal one: the normal one waits for at most the one statement already running", async ({ page }) => {
  await recording(page, "lane-fifty");
  await page.evaluate(async () => {
    const c = window.client!;
    const all: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) all.push(c.query(`RETURN 'L${i}' AS n`, null, { priority: "low" } as never));
    all.push(c.query("RETURN 'N' AS n", null));
    await Promise.all(all);
  });
  const names = (await page.evaluate(() => window.order)).map((o) => o.match(/'(\w+)'/)![1]);
  expect(names.indexOf("N")).toBeLessThanOrEqual(1);
  expect(names.filter((n) => n.startsWith("L"))).toEqual(Array.from({ length: 50 }, (_, i) => `L${i}`));
});

test("a slow low statement is not interrupted: a normal statement sent during it waits and then runs before the next low one", async ({ page }) => {
  await recording(page, "lane-slow");
  const result = await page.evaluate(async (slow) => {
    const c = window.client!;
    const first = c.query(slow, null, { priority: "low" } as never); // sent at once, and running when the others arrive
    await new Promise((r) => setTimeout(r, 20));
    const second = c.query("RETURN 'L2' AS n", null, { priority: "low" } as never);
    const normal = c.query("RETURN 'N' AS n", null);
    await Promise.all([first, second, normal]);
    return window.order.map((o) => o.split("|")[1]);
  }, SLOW);
  expect(result).toEqual(["low", "normal", "low"]);
});
