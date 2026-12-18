// covers-dp: FR-008
// covers-sr: FR-007, FR-008, FR-010, FR-011, FR-012, FR-013, SC-004, SC-005
import { describe, expect, it } from "vitest";
import { reconcile, AWAITING_TITLE, type Deps } from "../after-release.js";
import { GitHub, HostUnreachable, type Host, type Issue } from "../lib/github.js";
import type { Finding } from "../lib/verify-published.js";

const NOW = new Date("2026-12-20T00:00:00Z");
const old = "2026-12-01T00:00:00Z";
const recent = "2026-12-19T00:00:00Z";

class FakeHost implements Host {
  releases = new Map<string, string>();
  issues: Array<Issue & { labels: string[]; open: boolean; body: string }> = [];
  comments = new Map<number, string[]>();
  constructor(public tags: Array<{ name: string; sha: string; main?: boolean; date?: string }>, public failRelease = false) {}
  async listTags() { return this.tags.map((t) => ({ name: t.name, sha: t.sha })); }
  async isOnMain(sha: string) { return this.tags.find((t) => t.sha === sha)?.main !== false; }
  async commitDate(sha: string) { return this.tags.find((t) => t.sha === sha)?.date ?? old; }
  async hasRelease(tag: string) { return this.releases.has(tag); }
  async createRelease(tag: string, _n: string, body: string) { if (this.failRelease) throw new HostUnreachable("down"); this.releases.set(tag, body); }
  async findIssue(label: string, title: string, state: "open" | "all") { return this.issues.find((i) => i.labels.includes(label) && i.title === title && (state === "all" || i.open)) ?? null; }
  async createIssue(title: string, body: string, labels: string[]) { const i = { number: this.issues.length + 1, title, labels, open: true, body }; this.issues.push(i); return i; }
  async listComments(n: number) { return this.comments.get(n) ?? []; }
  async addComment(n: number, body: string) { this.comments.set(n, [...(this.comments.get(n) ?? []), body]); }
}

const registryOf = (published: Record<string, string[]> | "down"): typeof fetch => (async (url: string) => {
  if (published === "down") return new Response("down", { status: 503 });
  const name = decodeURIComponent(String(url).replace("https://registry.test/", ""));
  const v = published[name];
  return v ? new Response(JSON.stringify({ versions: Object.fromEntries(v.map((x) => [x, {}])) })) : new Response("{}", { status: 404 });
}) as typeof fetch;

const changelog = (versions: string[]) => `# pkg\n\n${versions.map((v) => `## ${v}\n\n- change in ${v}\n`).join("\n")}`;
const deps = (host: FakeHost, published: Record<string, string[]> | "down", over: Partial<Deps> = {}): Deps => ({
  host, repo: "relatedb/relate-contrib", registry: "https://registry.test", fetchImpl: registryOf(published), now: NOW,
  readAtTag: (tag, _f, file) => (file === "package.json" ? "{\"peerDependencies\":{}}" : changelog([tag.split("@").pop()!])),
  verify: async () => [],
  ...over,
});

describe("the after-release reconcile", () => {
  it("creates a Release from the changelog entry for a public version without one", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a" }]);
    const r = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.5"] }));
    expect(r.created).toEqual(["@relate/contrib-web@0.1.5"]);
    expect(host.releases.get("@relate/contrib-web@0.1.5")).toContain("change in 0.1.5");
  });

  it("opens one blog issue for a version whose patch is 0, and none for another", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.2.0", sha: "a" }, { name: "@relate/contrib-astro@0.1.3", sha: "b" }]);
    await reconcile(deps(host, { "@relate/contrib-web": ["0.2.0"], "@relate/contrib-astro": ["0.1.3"] }));
    expect(host.issues.map((i) => i.title)).toEqual(["Blog: @relate/contrib-web 0.2.0"]);
  });

  it("runs the verification, and on a finding reports it, creates no Release and tries again next time", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a" }]);
    const finding: Finding[] = [{ check: "peer-ranges", detail: "differ" }];
    const first = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.5"] }, { verify: async () => finding }));
    expect(first.created).toEqual([]);
    expect(first.failures).toHaveLength(1);
    expect(first.failures[0]!.title).toBe("Release @relate/contrib-web@0.1.5 failed verification");
    expect(first.failures[0]!.body).toContain("peer-ranges");
    expect(host.releases.size).toBe(0);
    const second = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.5"] }));
    expect(second.created).toEqual(["@relate/contrib-web@0.1.5"]);
  });

  it("fails the verification when the changelog has no entry for the version", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a" }]);
    const r = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.5"] }, { readAtTag: (_t, _f, file) => (file === "package.json" ? "{}" : changelog(["0.1.4"])) }));
    expect(r.failures[0]!.body).toContain("no entry for 0.1.5");
    expect(host.releases.size).toBe(0);
  });

  it("is idempotent: a second run creates no Release, blog issue or comment", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.2.0", sha: "a" }, { name: "@relate/contrib-astro@0.1.0", sha: "b" }]);
    const d = deps(host, { "@relate/contrib-web": ["0.2.0"] });
    await reconcile(d);
    const before = JSON.stringify([[...host.releases], host.issues, [...host.comments]]);
    const again = await reconcile(d);
    expect(again.created).toEqual([]);
    expect(JSON.stringify([[...host.releases], host.issues, [...host.comments]])).toBe(before);
  });

  it("completes what is missing after a partial failure without a second blog issue", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.2.0", sha: "a" }], true);
    await expect(reconcile(deps(host, { "@relate/contrib-web": ["0.2.0"] }))).rejects.toThrow(HostUnreachable);
    expect(host.issues).toHaveLength(1);
    host.failRelease = false;
    await reconcile(deps(host, { "@relate/contrib-web": ["0.2.0"] }));
    expect(host.issues).toHaveLength(1);
    expect(host.releases.size).toBe(1);
  });

  it("ignores a tag that is not on the main branch or does not name a package", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a", main: false }, { name: "@relate/contrib-@@x", sha: "b" }]);
    const r = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.5"] }));
    expect(r).toEqual({ created: [], failures: [], awaiting: [] });
  });

  it("notes a tag still not public after seven days once on one tracking issue, and none younger", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a", date: old }, { name: "@relate/contrib-astro@0.1.3", sha: "b", date: recent }, { name: "@relate/contrib-nextjs@0.1.1", sha: "c", date: old }]);
    const d = deps(host, {});
    const r = await reconcile(d);
    expect(r.awaiting).toEqual(["@relate/contrib-web@0.1.5", "@relate/contrib-nextjs@0.1.1"]);
    expect(host.issues.filter((i) => i.title === AWAITING_TITLE)).toHaveLength(1);
    expect(host.comments.get(1)).toHaveLength(2);
    // the comment names a failed run or a waiting peer, not an approval or a staged version (specs/017 FR-008)
    expect(host.comments.get(1)![0]).toMatch(/failed or is still waiting/);
    expect(host.comments.get(1)![0]).not.toMatch(/staged|approval/);
    await reconcile(d);
    expect(host.comments.get(1)).toHaveLength(2);
  });

  it("stops without creating anything when the registry or the host cannot be asked", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.5", sha: "a" }]);
    await expect(reconcile(deps(host, "down"))).rejects.toThrow(/gave no answer/);
    expect(host.releases.size).toBe(0);
    const fetchDown = (async () => { throw new Error("offline"); }) as typeof fetch;
    await expect(new GitHub("o/r", "t", fetchDown).listTags("@relate/")).rejects.toThrow(HostUnreachable);
  });

  it("with dryRun, reports and writes nothing", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.2.0", sha: "a" }, { name: "@relate/contrib-astro@0.1.5", sha: "b" }]);
    const r = await reconcile(deps(host, { "@relate/contrib-web": ["0.2.0"] }, { dryRun: true }));
    expect(r.created).toEqual(["@relate/contrib-web@0.2.0"]);
    expect(host.releases.size + host.issues.length).toBe(0);
  });
});

describe("the host client", () => {
  it("lists the tags matching a prefix, following an annotated tag to its commit", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string) => {
      calls.push(String(url));
      if (String(url).includes("matching-refs")) return new Response(JSON.stringify([{ ref: "refs/tags/@relate/contrib-web@0.1.5", object: { sha: "t1", type: "tag" } }, { ref: "refs/tags/@relate/contrib-astro@0.1.3", object: { sha: "c2", type: "commit" } }]));
      return new Response(JSON.stringify({ object: { sha: "c1" } }));
    }) as typeof fetch;
    const tags = await new GitHub("o/r", "t", fetchImpl).listTags("@relate/contrib-");
    expect(tags).toEqual([{ name: "@relate/contrib-web@0.1.5", sha: "c1" }, { name: "@relate/contrib-astro@0.1.3", sha: "c2" }]);
    expect(calls[0]).toContain("/repos/o/r/git/matching-refs/tags/@relate/contrib-");
  });
  it("leaves a legacy tag alone: no verification, no issue, no Release", async () => {
    const host = new FakeHost([{ name: "@relate/contrib-web@0.1.1", sha: "a" }]);
    const r = await reconcile(deps(host, { "@relate/contrib-web": ["0.1.1"] }, { skip: new Set(["@relate/contrib-web@0.1.1"]), verify: async () => [{ check: "provenance-missing", detail: "none" }] }));
    expect(r).toEqual({ created: [], failures: [], awaiting: [] });
    expect(host.releases.size).toBe(0);
  });
});
