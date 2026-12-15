import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * AI evaluations (`pnpm eval:ai`): call the real model, so they cost money and
 * are not part of `pnpm test`. They skip themselves without ANTHROPIC_API_KEY.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./src/features/ai/eval/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.eval.ts"],
    testTimeout: 180_000,
  },
});
