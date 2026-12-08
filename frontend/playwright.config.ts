import { defineConfig } from '@playwright/test'

// Uses the Microsoft Edge already installed on the machine (no browser download).
// Run from frontend/: `npm run build && npm run e2e`
const PORT = 8810

export default defineConfig({
  testDir: './e2e',
  outputDir: '../.cache/e2e/results',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['json', { outputFile: '../docs/results/e2e.json' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'msedge',
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'python ../scripts/e2e_server.py',
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PA_E2E_PORT: String(PORT) },
  },
})
