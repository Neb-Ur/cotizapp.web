import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
const chrome = existsSync(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
);
export default defineConfig({
  testDir: './e2e',
  timeout: 90000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    [
      'html',
      { outputFolder: 'tmp/automotive/playwright-report', open: 'never' },
    ],
  ],
  outputDir: 'tmp/automotive/test-results',
  use: {
    baseURL: process.env['AUTO_VALIDATION_URL'] || 'http://127.0.0.1:5010',
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'iphone',
      testMatch: 'mobile-demo.spec.ts',
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        channel: chrome ? 'chrome' : undefined,
        viewport: { width: 1360, height: 900 },
      },
    },
    {
      name: 'mobile',
      use: {
        channel: chrome ? 'chrome' : undefined,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
