import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "evals/**/*.test.ts", "bench/**/*.test.ts"],
    // Saved copies of old runs hold tests of their own.
    exclude: ["**/node_modules/**", "evals/.runs/**", "bench/speech/.cache/**"],
    environment: "node",
    // Some tests read thousands of visits, and a busy computer takes longer over them.
    testTimeout: 30_000,
  },
});
