// covers-bnd: FR-001, FR-002, FR-009, FR-015, SC-001, SC-002
import { expect, test } from "../../application/browser/fixtures.js";
import { openHarness, seed, waitStatus } from "../../application/browser/helpers.js";

declare global {
  interface Window {
    order: string[];
    replaced: number;
  }
}

async function recording(page: import("@playwright/test").Page, name: string, extra: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page);
  await page.evaluate(
    ([n, s, e]) => {
      window.order = [];
      window.replaced = 0;
      const client = window.app.make({ name: n, version: 1, seed: s }, e as Record<string, unknown>);
      client.on("replaced", () => window.replaced++);
      client.on("statement", (ev: any) => {
        if (ev.origin !== "internal") window.order.push(String(ev.statement.match(/'(\w+)'/)?.[1] ?? ev.statement));
      });
    },
    [name, seed, extra] as const,
  );
  await waitStatus(page, "ready");
}

const SLOW = "UNWIND range(1, 400000) AS i RETURN count(i) AS c";

test("under continuous normal statements, a low statement with maxWaitMs runs within its bound, and without it does not run while the traffic lasts", async ({ page }) => {
  await recording(page, "bnd-wait");
  const out = await page.evaluate(async () => {
    const c = window.client! as any;
    let stop = false;
    // a page that keeps a normal statement in flight all the time
    // (each statement is sent before the one before it is answered, so there is always one in flight: no gap for the lane)
    const traffic = (async () => {
      let n = 0;
      let previous: Promise<unknown> = c.query("RETURN 'T' AS n", null);
      while (!stop) {
        const next = c.query(`RETURN 'T${n++ % 3}' AS n`, null);
        await previous;
        previous = next;
      }
      await previous;
    })();
    const unbounded = c.query("RETURN 'UNBOUNDED' AS n", null, { priority: "low" });
    const bounded = c.query("RETURN 'BOUNDED' AS n", null, { priority: "low", maxWaitMs: 100 });
    await bounded;
    const unboundedRanBeforeTrafficEnded = window.order.includes("UNBOUNDED");
    stop = true;
    await traffic;
    await unbounded;
    return { unboundedRanBeforeTrafficEnded, boundedIndex: window.order.indexOf("BOUNDED"), unboundedIndex: window.order.indexOf("UNBOUNDED") };
  });
  expect(out.boundedIndex).toBeGreaterThan(-1);
  expect(out.unboundedRanBeforeTrafficEnded).toBe(false);
  expect(out.unboundedIndex).toBeGreaterThan(out.boundedIndex);
});

test("a run with timeoutMs: null outlives a short visitor timeout and the worker is not replaced, and without it the run ends as a timeout", async ({ page }) => {
  await recording(page, "bnd-null", { visitorTimeoutMs: 30 });
  const out = await page.evaluate(async (slow) => {
    const c = window.client! as any;
    const reason = (p: Promise<unknown>) => p.then(() => "resolved", (e: any) => e.reason);
    const none = await reason(c.run(slow, null, { timeoutMs: null }).result);
    const replacedAfterNone = window.replaced;
    const dflt = await reason(c.run(slow, null).result);
    return { none, replacedAfterNone, dflt };
  }, SLOW);
  expect(out.none).toBe("resolved");
  expect(out.replacedAfterNone).toBe(0);
  expect(out.dflt).toBe("timeout");
});
