import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests against the running dev stack (docker compose + api:4000 + web:3000 +
 * backoffice:3001). Uses the system Chrome, so no browser download is needed.
 *
 * Watching a run: `--headed` plus E2E_SLOWMO=<ms> slows every browser action so a person can
 * follow it; timeouts grow with it so the slower run does not fail on time.
 */
const slowMo = Number(process.env.E2E_SLOWMO ?? 0);
const slow = slowMo > 0 ? 1 + slowMo / 50 : 1;

export default defineConfig({
  testDir: "tests",
  timeout: 90_000 * slow,
  expect: { timeout: 15_000 * slow },
  workers: 1,
  reporter: [["list"]],
  use: {
    channel: "chrome",
    locale: "fa-IR",
    viewport: { width: 1360, height: 900 },
    trace: "retain-on-failure",
    launchOptions: { slowMo },
  },
});
