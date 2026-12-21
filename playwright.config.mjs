import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4174'
export default defineConfig({
  testDir: './tests/browser',
  timeout: 45000,
  use: { baseURL, viewport: { width: 1250, height: 760 }, screenshot: 'only-on-failure' },
  webServer: {
    command: 'python3 -m http.server 4174 --bind 127.0.0.1 --directory dist/site',
    url: baseURL,
    reuseExistingServer: false,
    stderr: 'ignore',
  },
})
