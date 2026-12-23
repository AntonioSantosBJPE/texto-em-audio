import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { keepCards, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll, detailUrl, makeText } from './support/study';
import { heard, TRACK_SOUND } from './support/unravel';

test.setTimeout(30_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });
const menu = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name, exact: true });
const failure = (page: Page) => page.getByText('Não foi possível carregar os cards.');
const start = (page: Page) => page.getByRole('link', { name: 'Revisar 3 cards' });
const heading = (page: Page) => page.getByRole('heading', { name: /^Leitura ?, card 1 de 3$/ });

async function textWithCards(page: Page) {
  const { id } = await makeText(page, 'Revisão', {
    sentences: 3,
    audio: true,
    timings: [
      [0, 600],
      [1800, 3300],
      [4200, 5700],
    ],
  });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Adicionar todas' }).click();
  await expect(page.getByRole('region', { name: 'Cards' })).toContainText('todas as 3 frases');
}

async function leaveForTexts(page: Page) {
  await menu(page, 'Textos').click();
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
}

test('sem rede de verdade ao abrir Cards: falha com "Tentar de novo", que recupera', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await textWithCards(page);
  // A tela abre uma vez antes: os arquivos dela vêm do cache.
  await page.goto('/cards');
  await expect(start(page)).toBeVisible();
  await leaveForTexts(page);
  await context.setOffline(true);
  await menu(page, 'Cards').click();
  await expect(failure(page)).toBeVisible();
  await checkAxeAndScroll(page, 'cards sem rede');

  await context.setOffline(false);
  await retry(page).click();
  await expect(start(page)).toBeVisible();
});

test('sem rede de verdade ao abrir a sessão: falha com "Tentar de novo", que recupera', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards');
  await start(page).click();
  await expect(heading(page)).toBeVisible();
  await page.getByRole('link', { name: 'Sair da sessão' }).click();
  await expect(start(page)).toBeVisible();
  await context.setOffline(true);
  await start(page).click();
  await expect(failure(page)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sair da sessão' })).toBeVisible();
  await checkAxeAndScroll(page, 'sessão sem rede');

  await context.setOffline(false);
  await retry(page).click();
  await expect(heading(page)).toBeFocused();
});

test('áudio do card que não carrega avisa, e o "Tentar de novo" toca a frase', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  await textWithCards(page);
  await keepCards('listening');
  // Barrado antes de o trecho carregar: a sessão pede o áudio ao abrir o card.
  const storage = /localhost:39000/;
  await page.route(storage, (route) => route.abort('failed'));
  await page.goto('/cards');
  await start(page).click();
  const notice = page.getByText('Não foi possível tocar esta frase.');
  await expect(notice).toBeVisible();
  expect((await heard(page)).plays.length).toBe(0);
  await checkAxeAndScroll(page, 'áudio do card falhou');

  await page.unroute(storage);
  await retry(page).click();
  await expect.poll(async () => (await heard(page)).plays.length).toBeGreaterThan(0);
  await expect(notice).toHaveCount(0);
});
