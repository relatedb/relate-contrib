// The few calls to the repository host that the after-release reconcile makes (ADR-013 amendment 2026-11-30). `fetch` is injected so
// that a test needs no network. A call that cannot be answered throws HostUnreachable: it is never taken for "nothing there".
export class HostUnreachable extends Error {}

export interface Issue {
  number: number;
  title: string;
}

/** What the reconcile needs of the host; the real client and a test's stand-in both provide it. */
export interface Host {
  listTags(prefix: string): Promise<Array<{ name: string; sha: string }>>;
  isOnMain(sha: string): Promise<boolean>;
  commitDate(sha: string): Promise<string>;
  hasRelease(tag: string): Promise<boolean>;
  createRelease(tag: string, name: string, body: string): Promise<void>;
  findIssue(label: string, title: string, state: "open" | "all"): Promise<Issue | null>;
  createIssue(title: string, body: string, labels: string[]): Promise<Issue>;
  listComments(issue: number): Promise<string[]>;
  addComment(issue: number, body: string): Promise<void>;
}

export class GitHub implements Host {
  constructor(
    private readonly repo: string,
    private readonly token: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly apiUrl = "https://api.github.com",
  ) {}

  private async call(method: string, path: string, body?: unknown, allow404 = false): Promise<any> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.apiUrl}/repos/${this.repo}${path}`, {
        method,
        headers: { accept: "application/vnd.github+json", "content-type": "application/json", ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (err) {
      throw new HostUnreachable(err instanceof Error ? err.message : String(err));
    }
    if (allow404 && res.status === 404) return null;
    if (!res.ok) throw new HostUnreachable(`the repository host answered ${res.status} to ${method} ${path}`);
    return res.status === 204 ? null : res.json();
  }

  async listTags(prefix: string) {
    const refs = (await this.call("GET", `/git/matching-refs/tags/${prefix}`)) as Array<{ ref: string; object: { sha: string; type: string } }>;
    const out: Array<{ name: string; sha: string }> = [];
    for (const r of refs) {
      let sha = r.object.sha;
      if (r.object.type === "tag") sha = (await this.call("GET", `/git/tags/${sha}`)).object.sha; // an annotated tag points at a tag object
      out.push({ name: r.ref.replace(/^refs\/tags\//, ""), sha });
    }
    return out;
  }
  async isOnMain(sha: string) {
    const r = await this.call("GET", `/compare/main...${sha}`);
    return r.status === "identical" || r.status === "behind";
  }
  async commitDate(sha: string) {
    return (await this.call("GET", `/commits/${sha}`)).commit.committer.date as string;
  }
  async hasRelease(tag: string) {
    return (await this.call("GET", `/releases/tags/${encodeURIComponent(tag)}`, undefined, true)) !== null;
  }
  async createRelease(tag: string, name: string, body: string) {
    await this.call("POST", "/releases", { tag_name: tag, name, body });
  }
  async findIssue(label: string, title: string, state: "open" | "all") {
    const list = (await this.call("GET", `/issues?labels=${encodeURIComponent(label)}&state=${state}&per_page=100`)) as Array<{ number: number; title: string; pull_request?: unknown }>;
    const hit = list.find((i) => !i.pull_request && i.title === title);
    return hit ? { number: hit.number, title: hit.title } : null;
  }
  async createIssue(title: string, body: string, labels: string[]) {
    const r = await this.call("POST", "/issues", { title, body, labels });
    return { number: r.number as number, title: r.title as string };
  }
  async listComments(issue: number) {
    return ((await this.call("GET", `/issues/${issue}/comments?per_page=100`)) as Array<{ body: string }>).map((c) => c.body);
  }
  async addComment(issue: number, body: string) {
    await this.call("POST", `/issues/${issue}/comments`, { body });
  }
}
