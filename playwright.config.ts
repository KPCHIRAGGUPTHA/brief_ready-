import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end and accessibility tests on the PRODUCTION build (`npm run build`
 * first). The server runs with no Gemini key, so nothing calls the model:
 * the journeys use offline mode or the server's rules-only path.
 * Locally set PW_CHANNEL=chrome to use the installed Chrome instead of
 * downloading Playwright's browser.
 */
const PORT = 3100;
export default defineConfig({
  testDir: "tests-e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    reducedMotion: "reduce", // skips the intro animation
    trace: "retain-on-failure",
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { GEMINI_API_KEY: "" },
  },
});
