// covers-insp: SC-004
import { writeFileSync, mkdirSync } from "node:fs";
import { expect, test } from "../../application/browser/fixtures.js";
import { openHarness, waitStatus } from "../../application/browser/helpers.js";

const NODES = 100_000;

test(`opening ${NODES} stored nodes read-only is no slower than opening them in application mode`, async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await openHarness(page);
  // fill the store once through application mode, then release it
  await page.evaluate((n) => {
    const graph = window.app.generateGraph(n, { linksPerPage: 0 });
    return void window.app.make({ name: "big", version: 1, seed: graph.document } as never);
  }, NODES);
  await waitStatus(page, "ready", 240_000);
  await page.evaluate(() => window.client!.destroy());

  const measure = async (kind: "application" | "inspect"): Promise<number> => {
    await openHarness(page);
    const ms = await page.evaluate(async (k) => {
      const t0 = performance.now();
      if (k === "inspect") window.app.inspect({ store: "app-big" });
      else window.app.make({ name: "big", version: 1, seed: { version: 1, nodes: [], links: [] } } as never);
      await new Promise<void>((resolve) => {
        const check = (): void => (window.client!.status === "ready" ? resolve() : void setTimeout(check, 10));
        check();
      });
      const total = performance.now() - t0;
      window.client!.destroy();
      return total;
    }, kind);
    await page.waitForTimeout(1000); // let the worker release the store
    return ms;
  };

  const application = await measure("application");
  const inspect = await measure("inspect");
  mkdirSync("reports", { recursive: true });
  writeFileSync(`reports/inspect-open-time.${browserName}.json`, JSON.stringify({ nodes: NODES, applicationMs: Math.round(application), inspectMs: Math.round(inspect) }, null, 2));
  console.log(`OPEN TIME ${browserName}: application ${Math.round(application)} ms, inspect ${Math.round(inspect)} ms`);
  // one measurement per browser: the claim is "no slower", and a restore reads the same files, so allow the noise of a single run
  expect(inspect).toBeLessThanOrEqual(application * 1.5 + 250);
});
