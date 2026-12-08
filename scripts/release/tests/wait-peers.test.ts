// covers-dp: SC-003
// covers-sr: FR-004, FR-005, FR-006, SC-002
import { describe, expect, it } from "vitest";
import { waitForPeers } from "../wait-peers.js";

/** A registry whose answer for a package can change with each poll. */
function registry(script: Record<string, Array<string[] | "down" | "absent">>): { fetchImpl: typeof fetch; polls: Record<string, number> } {
  const polls: Record<string, number> = {};
  const fetchImpl = (async (url: string) => {
    const name = decodeURIComponent(String(url).replace("https://registry.npmjs.org/", ""));
    const steps = script[name] ?? ["absent"];
    const i = Math.min(polls[name] ?? 0, steps.length - 1);
    polls[name] = (polls[name] ?? 0) + 1;
    const step = steps[i]!;
    if (step === "down") return new Response("down", { status: 503 });
    if (step === "absent") return new Response("{}", { status: 404 });
    return new Response(JSON.stringify({ versions: Object.fromEntries(step.map((v) => [v, {}])) }), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, polls };
}
const base = { intervalMs: 60_000, limitMs: 180 * 60_000, sleep: async () => {} };
const peers = { "@relate/contrib-web": ">=0.1.5 <1.0.0", "@relate/relate-wasm": ">=1.4.0 <=1.4.0", react: "*" };

describe("waiting for the peers of a release", () => {
  it("continues at once when every @relate peer is public at an accepted version, and does not look for the engine or others", async () => {
    const r = registry({ "@relate/contrib-web": [["0.1.5"]] });
    expect(await waitForPeers({ ...base, peers, fetchImpl: r.fetchImpl })).toEqual({ ok: true, waitedMs: 0 });
    expect(Object.keys(r.polls)).toEqual(["@relate/contrib-web"]);
  });

  it("continues when a peer becomes public while it waits", async () => {
    const r = registry({ "@relate/contrib-web": ["absent", "absent", [ "0.1.4" ], ["0.1.4", "0.1.5"]] });
    const result = await waitForPeers({ ...base, peers, fetchImpl: r.fetchImpl });
    expect(result).toEqual({ ok: true, waitedMs: 3 * 60_000 });
  });

  it("fails at the limit naming the peer and its range when it never appears", async () => {
    const r = registry({ "@relate/contrib-web": ["absent"] });
    const result = await waitForPeers({ ...base, limitMs: 5 * 60_000, peers, fetchImpl: r.fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("@relate/contrib-web (needs >=0.1.5 <1.0.0): not on the registry");
  });

  it("keeps waiting while the public versions are outside the range, and names them", async () => {
    const r = registry({ "@relate/contrib-web": [["0.1.3", "0.1.4"]] });
    const result = await waitForPeers({ ...base, limitMs: 2 * 60_000, peers, fetchImpl: r.fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("public versions 0.1.3, 0.1.4 do not satisfy it");
  });

  it("takes a registry that gives no answer as not yet, never as present", async () => {
    const r = registry({ "@relate/contrib-web": ["down"] });
    const result = await waitForPeers({ ...base, limitMs: 2 * 60_000, peers, fetchImpl: r.fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("the registry gave no answer");
  });

  it("does not wait for a package with no @relate peer", async () => {
    const r = registry({});
    expect(await waitForPeers({ ...base, peers: { "@relate/relate-wasm": ">=1.4.0 <=1.4.0" }, fetchImpl: r.fetchImpl })).toEqual({ ok: true, waitedMs: 0 });
    expect(r.polls).toEqual({});
  });

  it("reaches the gate once a core is public, for every dependent, with no re-run and no approval in between (SC-002; specs/017 SC-003)", async () => {
    const r = registry({ "@relate/contrib-web": ["absent", ["0.1.5"]] });
    const results = await Promise.all(["astro", "nextjs", "sveltekit"].map(() => waitForPeers({ ...base, peers, fetchImpl: r.fetchImpl })));
    expect(results.every((x) => x.ok)).toBe(true);
  });
});
