import { defineConfig } from '@playwright/test';

const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const pagesURL = `http://127.0.0.1:4174${basePath}`;
const devURL = 'http://127.0.0.1:5173/';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.mjs',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    browserName: 'chromium',
    headless: true,
    serviceWorkers: 'allow',
    baseURL: pagesURL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node scripts/serve-pages-build.mjs',
      url: pagesURL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173',
      url: devURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { ...process.env, BASE_PATH: '/' },
    },
  ],
});
