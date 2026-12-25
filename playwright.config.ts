import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const URL = 'http://localhost:4173';
// A preinstalled Chromium if there is one (override with PW_CHROMIUM_PATH), else Playwright's own.
const CHROMIUM = process.env.PW_CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: URL,
    // iPhone size and touch, run in the preinstalled Chromium (the device defaults to WebKit).
    ...devices['iPhone 15'],
    browserName: 'chromium',
    launchOptions: existsSync(CHROMIUM) ? { executablePath: CHROMIUM } : {},
    // So page.route sees every request.
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: false, // never test a stale build
  },
});
