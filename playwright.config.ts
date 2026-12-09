import { defineConfig } from '@playwright/test';
import { E2E_ORIGIN } from './e2e/support/env';

// O app de produção sobe no globalSetup (banco app_e2e recriado, migrado e semeado), numa porta própria.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { baseURL: E2E_ORIGIN, locale: 'pt-BR', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
