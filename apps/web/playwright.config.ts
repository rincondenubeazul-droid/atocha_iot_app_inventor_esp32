import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

/**
 * E2E of the critical flow against a production build (`pnpm build` first), the
 * collaboration server and the local Supabase stack (`pnpm db:start`). Traces are
 * off by default; run `pnpm test:e2e --trace on` to debug a failure.
 */
export default defineConfig({
  testDir: "./e2e",
  // The flows share one database: run them one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    // Must match Supabase's site_url so auth links and cookies line up.
    baseURL,
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    screenshot: "only-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm start",
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // Real-time collaboration server (`pnpm --filter collab build` first; its
      // settings come from apps/collab/.env).
      command: "pnpm --filter collab start",
      url: "http://localhost:1234/health",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
