import { defineConfig } from "@playwright/test";

// Runs against a real build, because the offline part only exists there:
//   pnpm build && pnpm exec playwright test -c src/ui/e2e
const PORT = Number(process.env.E2E_PORT ?? 3108);

export default defineConfig({
  testDir: ".",
  outputDir: "../../../.next/e2e",
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
  },
  projects: [
    { name: "desk", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: `pnpm exec next start -p ${PORT}`, port: PORT, cwd: "../../..", reuseExistingServer: true },
});
