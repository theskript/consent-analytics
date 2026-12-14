import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env.CI);
const origin = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: origin,
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'chrome',
      use: ci ? { ...devices['Desktop Chrome'] } : { ...devices['Desktop Chrome'], channel: 'chrome' }
    }
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    reuseExistingServer: !ci,
    timeout: 120_000
  }
});
