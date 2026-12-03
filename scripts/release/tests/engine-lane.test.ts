// covers-rel: FR-018, FR-019, FR-020, FR-021, FR-027, SC-006
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import YAML from "yaml";
import { checkCommand, DRIFT, engineLegs, engineScripts, failedTitles, mergeLegResults, runEngineChecks, runLeg } from "../engine-run.js";
import { readLegFiles } from "../merge-engine-results.js";
import { engineRunReport, type RunResult } from "../engine-run-report.js";
import { untestedReleases } from "../engine-releases.js";
import { raiseEngineRange } from "../raise-engine-range.js";
import { useEngine } from "../use-engine.js";
import { loadPackages, repoRoot } from "../lib/workspace.js";
import { makeFixture, type Fixture } from "./helpers/fixture-workspace.js";

let fx: Fixture | undefined;
afterEach(() => fx?.remove());
const REGISTRY = { versions: ["0.16.1", "0.17.0", "0.17.1-rc.1"], tested: ["0.16.1"] };
const wf = YAML.parse(readFileSync(join(repoRoot(), ".github/workflows/engine-release.yml"), "utf8")) as Record<string, any>;

/** A fake runner: commands for the named packages fail. */
const runner = (failing: string[]) => (command: string[]) => ({ status: failing.some((p) => command.includes(p)) ? 1 : 0 });

describe("pointing a checkout at an engine release", () => {
  it("replaces the override that links the vendored build with the release, sets the catalog entry, and keeps everything else", () => {
    fx = makeFixture();
    writeFileSync(join(fx.root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\ncatalog:\n  \"@relate/relate-wasm\": 0.16.1\nallowBuilds:\n  esbuild: true\noverrides:\n  "@relate/relate-wasm": "link:vendor/relate-wasm/pkg"\n');
    useEngine(fx.root, "0.17.0");
    const doc = YAML.parse(readFileSync(join(fx.root, "pnpm-workspace.yaml"), "utf8"));
    expect(doc.overrides).toEqual({ "@relate/relate-wasm": "0.17.0" });
    expect(doc.catalog["@relate/relate-wasm"]).toBe("0.17.0");
    expect(doc.allowBuilds).toEqual({ esbuild: true });
    expect(() => useEngine(fx!.root, "0.17.1-rc.1")).toThrow(/not a release/);
  });

  it("works on a workspace file with no overrides, and excludes the release from the minimum release age", () => {
    fx = makeFixture();
    writeFileSync(join(fx.root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\ncatalog:\n  \"@relate/relate-wasm\": 0.16.1\nminimumReleaseAgeExclude:\n  - \'@relate/relate-wasm@0.16.1\'\n');
    useEngine(fx.root, "0.17.0");
    useEngine(fx.root, "0.17.0"); // twice: no duplicate entry
    const doc = YAML.parse(readFileSync(join(fx.root, "pnpm-workspace.yaml"), "utf8"));
    expect(doc.catalog["@relate/relate-wasm"]).toBe("0.17.0");
    expect(doc.overrides).toEqual({ "@relate/relate-wasm": "0.17.0" }); // one engine for every package, including those that only peer on it
    expect(doc.minimumReleaseAgeExclude).toEqual(["@relate/relate-wasm@0.16.1", "@relate/relate-wasm@0.17.0"]);
  });
});

describe("the engine-release lane's commands", () => {
  it("runs a package's own script through the package, and a root: entry through the workspace root", () => {
    expect(checkCommand("@relate/contrib-astro", "test:astro")).toEqual(["pnpm", "--filter", "@relate/contrib-astro", "run", "test:astro"]);
    expect(checkCommand("@relate/contrib-react-admin", "root:test:react-admin-browsers")).toEqual(["pnpm", "run", "test:react-admin-browsers"]);
  });

  it("builds every package before it runs a leg's checks", () => {
    const steps = (wf.jobs.test.steps as any[]).map((x) => x.run ?? "");
    const build = steps.findIndex((r) => r.includes("pnpm -r build"));
    const run = steps.findIndex((r) => r.includes("engine-run.ts"));
    expect(build).toBeGreaterThan(-1);
    expect(build).toBeLessThan(run);
  });

  it("runs the legs as parallel jobs with their own time limit, one failing without stopping the rest", () => {
    expect(wf.jobs.test.strategy["fail-fast"]).toBe(false);
    expect(wf.jobs.test.strategy["max-parallel"]).toBeUndefined();
    expect(wf.jobs.test["timeout-minutes"]).toBeLessThanOrEqual(60);
    expect(wf.jobs.test.strategy.matrix.leg).toContain("needs.discover.outputs.legs");
  });
});

describe("the legs of an engine run", () => {
  const withBrowsers = (): Fixture => {
    const f = makeFixture();
    for (const [folder, name] of [["packages/astro", "@relate/contrib-astro"], ["packages/web", "@relate/contrib-web"]] as const) {
      const m = JSON.parse(readFileSync(join(f.root, folder, "package.json"), "utf8"));
      m.scripts = { ...m.scripts, [name === "@relate/contrib-web" ? "test:browsers" : "test:astro-browsers"]: "playwright test" };
      f.write(folder, m);
    }
    return f;
  };

  it("are a unit leg per package, a leg per browser for the packages with browser checks, and the drift check last", () => {
    fx = withBrowsers();
    const legs = engineLegs(fx.root).map((l) => l.id);
    expect(legs).toContain("web-units");
    expect(legs.filter((l) => l.startsWith("astro-"))).toEqual(["astro-units", "astro-chromium", "astro-firefox", "astro-webkit"]);
    expect(legs.filter((l) => l.startsWith("phaser-"))).toEqual(["phaser-units"]); // no browser checks: no browser legs
    expect(legs.at(-1)).toBe("drift");
  });

  it("no leg runs a traceability check, whether its script is named test:trace (the core) or test:<folder>-trace", () => {
    fx = makeFixture();
    const pkgs = loadPackages(fx.root);
    for (const pkg of pkgs) expect(engineScripts(fx.root, pkg).filter((s) => /trace$/.test(s))).toEqual([]);
  });

  it("a browser leg runs only the browser scripts, in its browser; a unit leg runs the rest", () => {
    fx = withBrowsers();
    const legs = engineLegs(fx.root);
    const seen: string[][] = [];
    const run = (cmd: string[]) => (seen.push(cmd), { status: 0 });
    runLeg(fx.root, "0.17.0", legs.find((l) => l.id === "astro-firefox")!, run);
    expect(seen).toEqual([["pnpm", "--filter", "@relate/contrib-astro", "run", "test:astro-browsers", "--project=firefox"]]);
    seen.length = 0;
    runLeg(fx.root, "0.17.0", legs.find((l) => l.id === "astro-units")!, run);
    expect(seen.map((c) => c[4])).toEqual(["test:astro"]);
    expect(seen.flat().join(" ")).not.toContain("--project");
  });

  it("name what failed: the browser and script for a browser leg", () => {
    fx = withBrowsers();
    const leg = engineLegs(fx.root).find((l) => l.id === "astro-webkit")!;
    const part = runLeg(fx.root, "0.17.0", leg, () => ({ status: 1 }));
    expect(part.results).toEqual([{ package: "@relate/contrib-astro", passed: false, failures: ["test:astro-browsers (webkit)"] }]);
  });

  it("join into one result in release order; a package passes only if every leg of it passed", () => {
    fx = withBrowsers();
    const legs = engineLegs(fx.root);
    const order = ["@relate/contrib-web", "@relate/contrib-astro"];
    const parts: Record<string, any> = {};
    for (const l of legs) parts[l.id] = { version: "0.17.0", results: [{ package: l.package, passed: !["astro-firefox", "astro-webkit"].includes(l.id), failures: l.browser && !["chromium"].includes(l.browser) ? [`x (${l.browser})`] : [] }] };
    const { missing, result } = mergeLegResults("0.17.0", legs, parts, order);
    expect(missing).toEqual([]);
    expect(result.results.find((r) => r.package === "@relate/contrib-astro")).toEqual({ package: "@relate/contrib-astro", passed: false, failures: ["x (firefox)", "x (webkit)"] });
    expect(result.results.find((r) => r.package === "@relate/contrib-web")!.passed).toBe(true);
    expect(result.results.at(-1)!.package).toBe(DRIFT);
  });

  it("an incomplete run names the legs that have no result", () => {
    fx = withBrowsers();
    const legs = engineLegs(fx.root);
    const parts: Record<string, any> = {};
    for (const l of legs.filter((x) => x.id !== "astro-webkit")) parts[l.id] = { version: "0.17.0", results: [{ package: l.package, passed: true, failures: [] }] };
    expect(mergeLegResults("0.17.0", legs, parts, ["@relate/contrib-web"]).missing).toEqual(["astro-webkit"]);
  });

  it("are read from one leg-result.json in each artifact folder", () => {
    fx = makeFixture();
    const dir = join(fx.root, "legs", "engine-leg-0.17.0-web-units");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "leg-result.json"), JSON.stringify({ leg: { id: "web-units", package: "@relate/contrib-web", browser: "" }, version: "0.17.0", results: [] }));
    expect(Object.keys(readLegFiles(join(fx.root, "legs")))).toEqual(["web-units"]);
  });
});

describe("the engine-release lane's decisions", () => {
  it("records a release as tested only after the legs were joined into one result", () => {
    const names = (wf.jobs.collect.steps as any[]).map((x) => x.name ?? x.run ?? x.uses);
    const join = names.findIndex((n) => n.includes("Join the legs"));
    const record = names.findIndex((n) => n.includes("Record the release as tested"));
    expect(join).toBeGreaterThan(-1);
    expect(record).toBeGreaterThan(join); // a step runs only if the earlier ones passed
    expect(wf.jobs.test.steps.some((x: any) => /git tag|engine-tested/.test(x.run ?? ""))).toBe(false);
    for (const job of ["report", "propose"]) expect(wf.jobs[job].if).toContain("needs.collect.result == 'success'");
  });

  it("a release whose tests pass raises every package's range by a recorded change; one whose tests fail raises none and reports", () => {
    fx = makeFixture();
    const names = ["@relate/contrib-web", "@relate/contrib-astro", "@relate/contrib-nextjs", "@relate/contrib-observable", "@relate/contrib-sveltekit", "@relate/contrib-react-admin", "@relate/contrib-phaser"];

    // a pass: every package passes
    const pass = runEngineChecks(fx.root, "0.17.0", runner([]));
    expect(pass.results.every((r) => r.passed)).toBe(true);
    expect(engineRunReport(pass, "u")).toBeNull();
    const raised = raiseEngineRange(fx.root, "0.17.0", pass.results.filter((r) => r.package.startsWith("@relate/")).map((r) => r.package), REGISTRY.versions);
    expect(raised.raised.sort()).toEqual(names.filter((n) => !["@relate/contrib-react-admin", "@relate/contrib-phaser"].includes(n)).sort());
    expect(raised.skipped.sort()).toEqual(["@relate/contrib-phaser", "@relate/contrib-react-admin"]);

    fx.remove();
    fx = makeFixture();
    // a fail: the core and the data provider fail, the rest pass
    const fail = runEngineChecks(fx.root, "0.17.0", runner(["@relate/contrib-web", "@relate/contrib-react-admin"]));
    expect(fail.results.filter((r) => !r.passed).map((r) => r.package).sort()).toEqual(["@relate/contrib-react-admin", "@relate/contrib-web"]);
    const report = engineRunReport(fail, "u")!;
    expect(report.title).toBe("Engine release 0.17.0 breaks packages");
    const ok = fail.results.filter((r) => r.passed && r.package.startsWith("@relate/")).map((r) => r.package);
    raiseEngineRange(fx.root, "0.17.0", ok, REGISTRY.versions);
    const webRange = JSON.parse(readFileSync(join(fx.root, "packages/web/package.json"), "utf8")).peerDependencies["@relate/relate-wasm"];
    expect(webRange).toBe(">=0.16.1 <=0.16.1"); // the failing package's range did not move
  });

  it("a release already tested, a prerelease, and a package already at the release change nothing", () => {
    fx = makeFixture();
    expect(untestedReleases(REGISTRY.versions, [], REGISTRY.tested)).toEqual(["0.17.0"]); // 0.16.1 tested, the rc is never tested
    raiseEngineRange(fx.root, "0.17.0", ["@relate/contrib-astro"], REGISTRY.versions);
    const again = raiseEngineRange(fx.root, "0.17.0", ["@relate/contrib-astro"], REGISTRY.versions);
    expect(again).toMatchObject({ raised: [], leftAlone: ["@relate/contrib-astro"] });
  });

  it("two untested releases are tested once each, in order", () => {
    expect(untestedReleases(["0.17.1", "0.17.0", "0.17.0"], [], [])).toEqual(["0.17.0", "0.17.1"]);
  });

  it("reads the failed test titles from a package's Vitest report", () => {
    fx = makeFixture();
    mkdirSync(join(fx.root, "packages/web/reports"), { recursive: true });
    const report = { testResults: [{ assertionResults: [{ status: "passed", fullName: "ok" }, { status: "failed", fullName: "the engine reports an error in the result" }] }] };
    writeFileSync(join(fx.root, "packages/web/reports/vitest.json"), JSON.stringify(report));
    expect(failedTitles(report)).toEqual(["the engine reports an error in the result"]);
    const run = runEngineChecks(fx.root, "0.17.0", runner(["@relate/contrib-web"]));
    expect(run.results.find((r) => r.package === "@relate/contrib-web")!.failures).toEqual(["the engine reports an error in the result"]);
  });

  it("runs the drift check once for the workspace and attributes its failure", () => {
    fx = makeFixture();
    const run = runEngineChecks(fx.root, "0.17.0", (cmd) => ({ status: cmd.includes("test:drift") ? 1 : 0 }));
    expect(run.results.at(-1)).toMatchObject({ package: "(drift check)", passed: false });
  });
});

describe("the engine-release workflow", () => {
  it("starts from a repository dispatch of type engine-release, an hourly schedule and a manual start", () => {
    expect(Object.keys(wf["on"]).sort()).toEqual(["repository_dispatch", "schedule", "workflow_dispatch"]);
    expect(wf["on"].repository_dispatch.types).toEqual(["engine-release"]);
    expect(wf["on"].schedule[0].cron).toMatch(/^\d+ \* \* \* \*$/);
  });

  it("tests each release once, and never cancels a run that is testing one", () => {
    expect(wf["jobs"].test.strategy.matrix.version).toContain("needs.discover.outputs.versions");
    expect(wf["jobs"].collect.strategy.matrix.version).toContain("needs.discover.outputs.versions");
    expect(wf["concurrency"]["cancel-in-progress"]).toBe(false);
    expect(wf["jobs"].test.if).toContain("versions != '[]'");
  });

  it("holds the proposal at an approval environment and runs the report only on a failure's text", () => {
    expect(wf["jobs"].propose.environment).toBe("engine-release-approval");
    expect(wf["jobs"].propose.needs).toContain("collect");
    expect(wf["jobs"].test.environment).toBeUndefined();
    expect(wf["jobs"].report.environment).toBeUndefined();
    const text = wf["jobs"].report.steps.find((s: any) => s.uses === "./.github/actions/report-failure");
    expect(text.if).toContain("steps.text.outputs.title != ''");
    expect(text.with.label).toBe("engine-release");
  });

  it("installs every browser for the drift leg, which runs all of the conformance checks, and one for a browser leg", () => {
    const setup = wf["jobs"].test.steps.find((s: any) => s.uses === "./.github/actions/setup");
    expect(setup.with.browsers).toContain("matrix.leg.id == 'drift' && 'chromium firefox webkit'");
    expect(setup.with.browsers).toContain("matrix.leg.browser");
  });

  it("commits the proposal from the manifests, the recorded changes and the lockfile only, not the downloaded results", () => {
    const step = wf["jobs"].propose.steps.find((s: any) => s.name === "Open a pull request with the recorded changes");
    expect(step.run).not.toMatch(/git add (-A|--all|\.\s)/);
    expect(step.run).toContain("git add .changeset 'packages/*/package.json' pnpm-lock.yaml");
    // the lockfile records the peer ranges, so it is updated before it is staged
    expect(step.run.indexOf("pnpm install --lockfile-only --no-frozen-lockfile")).toBeGreaterThan(-1);
    expect(step.run.indexOf("pnpm install --lockfile-only")).toBeLessThan(step.run.indexOf("git add"));
  });

  it("does not start a release and publishes nothing: no id-token permission and no publish step anywhere", () => {
    const text = readFileSync(join(repoRoot(), ".github/workflows/engine-release.yml"), "utf8");
    expect(text).not.toMatch(/id-token|npm publish|pnpm publish/);
  });
});
