import { defineConfig, devices } from '@playwright/test';

// Suite E2E de El Meridiano (MD #7 §3). En CI el workflow levanta `npm run start` antes de correr
// los tests; en local, `webServer` lo levanta si no hay nada escuchando en el puerto 3000.
export default defineConfig({
  testDir: './tests',
  // Los tests unitarios (node:test) viven en tests/unit y se ejecutan con npm run test:unit.
  testIgnore: 'unit/**',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    timezoneId: 'America/Lima',
    locale: 'es-PE',
    // Para usar un Chromium ya instalado en vez del que descarga `npx playwright install`.
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [
    { name: 'desktop-chromium', testIgnore: ['unit/**', '**/movil.spec.ts'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'movil-chromium', testMatch: '**/movil.spec.ts', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
