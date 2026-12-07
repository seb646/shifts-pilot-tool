import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

const PORT = Number(process.env.E2E_PORT || 3000)
export const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`

/**
 * End-to-end tests. Needs a migrated Postgres at DATABASE_URL and the seeded admin
 * (SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD). Starts `pnpm dev` unless E2E_BASE_URL is set.
 */
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Use a system Chrome when Playwright's bundled browser isn't installed.
        ...(process.env.PLAYWRIGHT_CHROME_PATH && {
          launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME_PATH },
        }),
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'pnpm dev',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
        env: { RATE_LIMIT_SCALE: '20', PORT: String(PORT) },
      },
})
