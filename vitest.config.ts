import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@procab/engine": path.resolve(__dirname, "packages/engine/src/index.ts"),
    },
  },
  test: {
    include: [
      "packages/engine/tests/**/*.test.ts",
      "apps/desktop/src/**/*.test.ts",
      "apps/desktop/electron/**/*.test.ts",
    ],
    environment: "node",
    clearMocks: true,
    restoreMocks: true,
  },
});
