import { defineConfig } from "vitest/config";

// the @perf unit tests: timings that depend on the machine, run by the nightly performance workflow
export default defineConfig({
  test: {
    include: ["tests/observability/perf/**/*.test.ts", "tests/attribution/perf/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
