import { defineConfig, devices } from '@playwright/test'

const port = 4175
const baseURL = `http://127.0.0.1:${port}`

const softwareWebGL = { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }

export default defineConfig({
  testDir: './tests',
  use: { baseURL },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: softwareWebGL } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], launchOptions: softwareWebGL } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: baseURL,
  },
})
