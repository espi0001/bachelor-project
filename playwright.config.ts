import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import { AUTH_FILE } from "./e2e/auth-file";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

// Every page is checked in light and dark mode, because the colours (and so the contrast) differ.
const COLOR_SCHEMES = ["light", "dark"] as const;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...COLOR_SCHEMES.flatMap((colorScheme) => [
      {
        name: `public-${colorScheme}`,
        testMatch: /public-pages\.spec\.ts/,
        use: { ...devices["Desktop Chrome"], colorScheme },
      },
      {
        name: `signed-in-${colorScheme}`,
        testMatch: /signed-in-pages\.spec\.ts/,
        dependencies: ["setup"],
        use: { ...devices["Desktop Chrome"], colorScheme, storageState: AUTH_FILE },
      },
    ]),
  ],
  // The production build, as the Next.js guide recommends: dev mode adds overlays and is slower.
  // Locally a running `npm run dev` or `npm start` on port 3000 is reused.
  webServer: {
    command: "npm run build && npm run start",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
