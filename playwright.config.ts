import { defineConfig, devices } from '@playwright/test';

const URL = 'http://localhost:4173';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: URL,
    // iPhone size and touch, run in the preinstalled Chromium (the device defaults to WebKit).
    ...devices['iPhone 15'],
    browserName: 'chromium',
    launchOptions: { executablePath: '/opt/pw-browsers/chromium' },
    // So page.route sees every request.
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: false, // never test a stale build
  },
});
