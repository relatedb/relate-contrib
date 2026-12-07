import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/attribution/unit/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
  },
});
