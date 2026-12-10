// covers-docs: FR-025
// The workflows that publish the site and route issues (ADR-014 2.5, 2.6): their triggers, their permissions, and that an issue's text is
// only ever data. The workflow files are read as written; nothing is run against GitHub.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { repoRoot } from "../../release/lib/workspace.js";
import { failureBody } from "../failure-body.js";
import { PACKAGES, packageLabel, packageName } from "../package-label.js";

const root = repoRoot();
const text = (p: string) => readFileSync(join(root, p), "utf8");
const load = (p: string) => YAML.parse(text(p)) as Record<string, any>;

describe("the docs workflow", () => {
  const wf = load(".github/workflows/docs.yml");
  it("runs when the site or a package's docs change on main, and when started with a package and a tag", () => {
    expect(wf["on"].push.branches).toEqual(["main"]);
    expect(wf["on"].push.paths).toEqual(expect.arrayContaining(["docs-site/**", "packages/*/docs/**"]));
    expect(Object.keys(wf["on"].workflow_dispatch.inputs).sort()).toEqual(["package", "tag"]);
  });
  it("publishes to Pages with only the permissions each job needs", () => {
    expect(wf["permissions"]).toEqual({ contents: "read" });
    expect(wf["jobs"].deploy.permissions).toEqual({ pages: "write", "id-token": "write" });
    expect(wf["jobs"].deploy.environment.name).toBe("github-pages");
    expect(wf["jobs"].report.permissions).toEqual({ contents: "read", issues: "write" });
    expect(text(".github/workflows/docs.yml")).not.toMatch(/secrets\.(?!GITHUB_TOKEN)/);
  });
  it("assembles from the release tags and keeps the last good sections between runs", () => {
    const steps: any[] = wf["jobs"].build.steps;
    expect(steps[0].with["fetch-tags"]).toBe(true);
    expect(steps.some((s) => String(s.uses).startsWith("actions/cache@") && s.with.path === "docs-site/.sections" && s.with["restore-keys"])).toBe(true);
    expect(steps.some((s) => s.run === "pnpm docs:assemble")).toBe(true);
    expect(steps.some((s) => s.env?.DOCS_BASE === "/${{ github.event.repository.name }}/")).toBe(true);
  });
  it("is not a gate: it files a tracking issue and nothing in a release depends on it", () => {
    expect(wf["jobs"].report.steps.some((s: any) => s.uses === "./.github/actions/report-failure")).toBe(true);
    for (const f of readdirSync(join(root, ".github/workflows")).filter((n) => /^(release|engine-release)\.yml$/.test(n))) {
      expect(text(`.github/workflows/${f}`)).not.toContain("docs.yml");
    }
  });
  it("hands the dispatched package and tag over as environment values, not as part of a command", () => {
    for (const [name, step] of (wf["jobs"].build.steps as any[]).entries()) {
      if (typeof step.run === "string") expect(step.run, `step ${name}`).not.toMatch(/\$\{\{\s*(inputs|github\.event)\./);
    }
  });
});

describe("the after-release dispatch", () => {
  const wf = load(".github/workflows/after-release.yml");
  it("starts the docs workflow once per newly verified release, with a token that may only start workflows", () => {
    const job = wf["jobs"].docs;
    expect(job.needs).toBe("reconcile");
    expect(job.if).toContain("created");
    expect(job.permissions).toEqual({ actions: "write", contents: "read" });
    expect(job.strategy.matrix.tag).toContain("created");
    const run = job.steps[0].run as string;
    expect(run).toContain("gh workflow run docs.yml");
    expect(run).not.toMatch(/\$\{\{/);
  });
  it("leaves the reconcile job's permissions as they were", () => {
    expect(wf["jobs"].reconcile.permissions).toEqual({ contents: "write", issues: "write" });
  });
});

describe("the issue forms and the labelling workflow", () => {
  const forms = ["bug", "feature"].map((n) => load(`.github/ISSUE_TEMPLATE/${n}.yml`));
  it("offers a bug report and a feature request, each requiring a package from the list and a version", () => {
    for (const f of forms) {
      const pkg = f["body"].find((b: any) => b.id === "package");
      expect(pkg.type).toBe("dropdown");
      expect(pkg.validations.required).toBe(true);
      expect(pkg.attributes.options).toEqual(PACKAGES.map(packageName));
      expect(f["body"].find((b: any) => b.id === "version").validations.required).toBe(true);
    }
  });
  it("offers no discussions or contact links, and keeps blank issues for questions", () => {
    const cfg = load(".github/ISSUE_TEMPLATE/config.yml");
    expect(cfg["blank_issues_enabled"]).toBe(true);
    expect(cfg["contact_links"]).toBeUndefined();
  });
  it("labels from the package value only: a value outside the list, or text elsewhere in the issue, gives no label", () => {
    const form = (value: string, extra = "") => `### Package\n\n${value}\n\n### Version\n\n0.1.8\n\n### Details\n\n${extra}`;
    expect(packageLabel(form("@relate/contrib-astro"))).toBe("pkg:astro");
    expect(packageLabel(form("@relate/contrib-react-admin"))).toBe("pkg:react-admin");
    expect(packageLabel(form("@relate/contrib-astro\r\n\r\n").replace(/\n/g, "\r\n"))).toBe("pkg:astro");
    expect(packageLabel(form("@relate/contrib-astro; rm -rf /"))).toBeNull();
    expect(packageLabel(form("@relate/contrib-nothing"))).toBeNull();
    expect(packageLabel(form("_No response_", "### Package\n\n@relate/contrib-web"))).toBeNull();
    expect(packageLabel("just a blank issue about @relate/contrib-web")).toBeNull();
  });
  it("runs on a new issue with only the permission to write issues, and keeps the issue's text out of the command", () => {
    const wf = load(".github/workflows/label-package.yml");
    expect(wf["on"].issues.types).toEqual(["opened"]);
    expect(wf["jobs"].label.permissions).toEqual({ contents: "read", issues: "write" });
    const steps: any[] = wf["jobs"].label.steps;
    for (const s of steps) if (typeof s.run === "string") expect(s.run).not.toMatch(/\$\{\{\s*github\.event/);
    expect(steps.some((s) => s.env?.ISSUE_BODY === "${{ github.event.issue.body }}")).toBe(true);
    for (const p of PACKAGES) expect(text(".github/workflows/label-package.yml")).toContain(p);
  });
});

describe("the assembly failure report", () => {
  it("is empty when every section assembled, and lists each failed section otherwise", () => {
    expect(failureBody([])).toBe("");
    const body = failureBody([{ package: "@relate/contrib-astro", tag: "@relate/contrib-astro@0.1.6", reason: "front matter\nmissing" }]);
    expect(body).toContain("`@relate/contrib-astro` at `@relate/contrib-astro@0.1.6`: front matter missing");
    expect(body).toContain("last good section");
  });
});
