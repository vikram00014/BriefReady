import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  outputDir: "./test-results/browser",
  testDir: "./tests/e2e",
  timeout: 45_000,
  retries: 0,
  // Desktop engines share the host clipboard during real copy-and-paste checks.
  workers: 1,
  use: {
    baseURL: process.env.BRIEFREADY_TEST_URL || "http://127.0.0.1:3187",
    trace: "retain-on-failure",
  },
  webServer: process.env.BRIEFREADY_TEST_URL ? undefined : {
    command: "npm run start -- --hostname 127.0.0.1 --port 3187",
    url: "http://127.0.0.1:3187",
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: "desktop-chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } },
    },
    { name: "firefox", testMatch: /viewport.spec.ts/, use: { ...devices["Desktop Firefox"] } },
    {
      name: "webkit",
      testMatch: /resilience\.spec\.ts/,
      use: { ...devices["Desktop Safari"] },
    },
  ],
});
