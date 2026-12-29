import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e-cinema',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'VITE_TMDB_API_KEY=e2e VITE_PROVIDER_API_URL=http://127.0.0.1:4174 npm run dev -- --port 4174 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
