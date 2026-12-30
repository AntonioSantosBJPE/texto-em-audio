import type { Page } from '@playwright/test';
import { E2E_USER } from './env';
import { waitForHydration } from './fixtures';

export async function fillAndSubmit(page: Page, password: string) {
  await page.getByLabel('E-mail').fill(E2E_USER.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

export async function login(page: Page, path = '/login') {
  await page.goto(path);
  await fillAndSubmit(page, E2E_USER.password);
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  // Entrar é uma carga completa: clicar antes da hidratação vira outra carga (link) ou se perde (botão).
  await waitForHydration(page);
}
