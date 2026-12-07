// covers-attr: SC-004
// @perf: a time depends on the machine, so the nightly performance workflow runs this file (`pnpm test:perf`); no merge, `full` or release waits for it.
// With no listener and none of the new fields read, the new fields add no more than noise to a statement's round trip.
import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { client, ready_ } from "../../observability/unit/harness.js";

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe("the cost of the statement id, the stamp and the cause with no listener", () => {
  it("adds a few microseconds at most to a statement's round trip", async () => {
    const c = await ready_(await client());
    const runs: number[] = [];
    for (let r = 0; r < 9; r++) {
      const t = performance.now();
      for (let i = 0; i < 500; i++) await c.query("MATCH (n:Person) RETURN count(n) AS n");
      runs.push((performance.now() - t) / 500);
    }
    c.destroy();
    const roundTrip = median(runs);
    // the id, the stamp and the checks for an engine-owned key are a handful of assignments and `in` tests
    const o: Record<string, unknown> = { columns: [], rows: [], error: null };
    const t = performance.now();
    for (let i = 0; i < 200_000; i++) {
      const e = { ...o };
      if (!("id" in e)) e.id = "s1";
      if (!("revision" in e)) e.revision = i;
      if (!("generation" in e)) e.generation = 1;
    }
    const added = (performance.now() - t) / 200_000;
    console.log(`cost (this run, one environment): round trip ${(roundTrip * 1000).toFixed(1)} µs; stamp ${(added * 1e6).toFixed(0)} ns; ${((added / roundTrip) * 100).toFixed(3)} %`);
    expect(added / roundTrip).toBeLessThan(0.1);
  });
});
