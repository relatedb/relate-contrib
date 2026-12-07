// covers-attr: FR-001, FR-002, FR-003, FR-004, FR-006, FR-007, FR-010, FR-015, SC-001, SC-002, SC-003
import { expect, test } from "../../application/browser/fixtures.js";
import { openHarness, seed, waitStatus } from "../../application/browser/helpers.js";

declare global {
  interface Window {
    events: Array<Record<string, any>>;
  }
}

/** A ready application client whose statement events are recorded. */
async function recording(page: import("@playwright/test").Page, name: string): Promise<void> {
  await openHarness(page);
  await page.evaluate(
    ([n, s]) => {
      window.events = [];
      const client = window.app.make({ name: n, version: 1, seed: s });
      client.on("statement", (e: any) => {
        if (e.origin !== "internal") window.events.push(e);
      });
    },
    [name, seed] as const,
  );
  await waitStatus(page, "ready");
}

test("identical statements from a tool and a page are told apart by label, and an id joins an event to its result", async ({ page }) => {
  await recording(page, "attr-label");
  const out = await page.evaluate(async () => {
    const c = window.client! as any;
    const [mine, theirs] = await Promise.all([c.query("RETURN 1 AS n", null, { label: "devtools" }), c.query("RETURN 1 AS n", null)]);
    return { mine: mine.id, theirs: theirs.id, events: window.events.map((e) => ({ id: e.id, label: e.label })) };
  });
  expect(out.mine).not.toBe(out.theirs);
  expect(out.events.filter((e) => e.label === "devtools")).toEqual([{ id: out.mine, label: "devtools" }]);
  expect(out.events.filter((e) => e.label === null)).toEqual([{ id: out.theirs, label: null }]);
});

test("a result reports the revision after its statement, in order, however the replies interleave with client.revision", async ({ page }) => {
  await recording(page, "attr-revision");
  const out = await page.evaluate(async () => {
    const c = window.client! as any;
    const start = c.revision;
    const calls = [
      c.query("RETURN 1 AS n", null),
      c.query("CREATE (:Note {t: 'a'})", null),
      c.query("RETURN 2 AS n", null),
      c.query("CREATE (:Note {t: 'b'})", null),
    ];
    const results = await Promise.all(calls);
    return { start, revisions: results.map((r: any) => r.revision), generations: results.map((r: any) => r.generation), now: c.generation, final: c.revision };
  });
  expect(out.revisions).toEqual([out.start, out.start + 1, out.start + 1, out.start + 2]);
  expect(out.generations.every((g: number) => g === out.now)).toBe(true);
  expect(out.final).toBe(out.start + 2);
});

test("stopping a run rejects the page's statement in flight as lost, caused by the stop", async ({ page }) => {
  await recording(page, "attr-cause");
  const out = await page.evaluate(async () => {
    const c = window.client! as any;
    const run = c.run("UNWIND range(1, 5000000) AS i RETURN count(i) AS c", null);
    const other = c.query("RETURN 1 AS n", null).then(
      () => ({ reason: "resolved", cause: null }),
      (e: any) => ({ reason: e.reason, cause: e.cause ?? null }),
    );
    await new Promise((r) => setTimeout(r, 50));
    run.stop();
    const stopped = await run.result.then(() => "resolved", (e: any) => e.reason);
    return { other: await other, stopped };
  });
  expect(out.stopped).toBe("stopped");
  // the second statement was queued behind the running one, so the stop took it with it, and said why
  expect(out.other).toEqual({ reason: "lost", cause: "stopped" });
});
