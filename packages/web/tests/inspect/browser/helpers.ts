import type { Page } from "@playwright/test";
import { openHarness, seed, waitStatus } from "../../application/browser/helpers.js";

/** Fill an application store through application mode, then leave the page so that the store is released. */
export async function fillApplication(page: Page, name: string, version = 1): Promise<void> {
  await openHarness(page);
  await page.evaluate(([n, v, s]) => void window.app.make({ name: n, version: v, seed: s } as never), [name, version, seed] as const);
  await waitStatus(page, "ready");
  await page.evaluate(() => window.client!.query("CREATE (:Note {text: 'one'}), (:Note {text: 'two'})"));
  await page.evaluate(() => window.client!.destroy());
}

/** A content cache store `rel-<id>` with two nodes, made through a descriptor and a store. */
export async function fillCache(page: Page, id: string): Promise<void> {
  await openHarness(page);
  await page.evaluate(async (cacheId) => {
    const data = { version: 1, nodes: [{ id: "a", labels: ["T"] }, { id: "b", labels: ["T"] }], links: [{ source: "a", target: "b", type: "R" }] };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    const descriptor = { version: 1, id: cacheId, revision: "r1", data: { url, nodes: 2, links: 1 } };
    const client = window.app.core.createClient({ engineUrl: window.app.engineUrl, navigation: "multi-page", store: true, graph: { descriptor } } as never);
    await new Promise<void>((resolve) => {
      const check = (): void => (client.status === "ready" || client.status === "failed" ? resolve() : void setTimeout(check, 20));
      check();
    });
    window.client = client;
    client.destroy();
  }, id);
}

/** Start an inspect client and wait until it is ready or has failed. */
export async function inspectClient(page: Page, options: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<string> {
  await page.evaluate(([o, x]) => void window.app.inspect(o as never, x as never), [options, extra] as const);
  await page.waitForFunction(() => ["ready", "failed"].includes(window.client!.status), undefined, { timeout: 60_000 });
  return page.evaluate(() => window.client!.status);
}

/** The catalog file's text (null when there is none) and the store directories, as the origin-private storage shows them. */
export async function snapshot(page: Page): Promise<{ catalog: string | null; stores: string[] }> {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    let catalog: string | null = null;
    try {
      const dir = await root.getDirectoryHandle("relate-web");
      catalog = await (await (await dir.getFileHandle("catalog.json")).getFile()).text();
    } catch {
      /* no catalog */
    }
    const stores: string[] = [];
    try {
      const dir = await root.getDirectoryHandle("relate");
      for await (const [name] of (dir as any).entries()) stores.push(name);
    } catch {
      /* no stores */
    }
    return { catalog, stores: stores.sort() };
  });
}

/** Write the catalog file as an earlier run could have left it (a hand-made state, for the stores the owner would refuse). */
export async function writeCatalog(page: Page, text: string): Promise<void> {
  await page.evaluate(async (body) => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("relate-web", { create: true });
    const file = await dir.getFileHandle("catalog.json", { create: true });
    const w = await file.createWritable();
    await w.write(body);
    await w.close();
  }, text);
}
