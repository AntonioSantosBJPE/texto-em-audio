import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { hardSentences, openFilteredList, train } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { pathOf, search } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const failure = (page: Page) => page.getByText('Não foi possível carregar os cards.');
const first = (page: Page) => page.getByRole('heading', { name: /card 1 de 2$/ });
const leave = (page: Page) => page.getByRole('link', { name: 'Sair da sessão' });

async function start(page: Page) {
  await login(page);
  await hardSentences(page);
  await openFilteredList(page);
  await page.waitForLoadState('networkidle');
}

test('treino sem rede: falha no lugar, sai para a lista e recupera', async ({ page, context, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  await context.setOffline(true);
  await train(page, 2).click();
  await expect(failure(page)).toBeVisible();
  await expect(leave(page)).toBeVisible();
  await checkAxeAndScroll(page, 'treino sem rede');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(first(page)).toBeFocused();
});

test('treino com a leitura abortada: "Tentar de novo" e sair com o filtro', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  // A única chamada POST neste ponto é a do treino.
  const block = '**/_serverFn/**';
  await page.route(block, (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await train(page, 2).click();
  await expect(failure(page)).toBeVisible();
  await leave(page).click();
  await expect(train(page, 2)).toBeVisible();
  expect(pathOf(page)).toBe('/cards/dificeis');
  expect(search(page)).toEqual({ tag: 'viagem' });

  await train(page, 2).click();
  await expect(failure(page)).toBeVisible();
  await page.unroute(block);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(first(page)).toBeFocused();
});
