import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { capture } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { createText } from './support/texts';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const titles = (page: Page) => page.getByRole('listitem').getByRole('heading', { level: 2 });
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });
const failure = (page: Page) => page.getByText('Não foi possível calcular a ordem. A lista está em Recentes.');
const calculating = (page: Page) => page.getByText('Calculando a ordem…');

// Por facilidade: "Fácil" (menos novas) e "Difícil"; em Recentes, o contrário.
async function makeTexts(page: Page) {
  await createText(page, 'Fácil', { body: 'Cat.' });
  await createText(page, 'Difícil', { body: 'Sun moon star.' });
}

// O endereço da leitura do vocabulário: aberta em Recentes, é a única que a página pede depois do HTML.
async function vocabularyPath(page: Page): Promise<string> {
  const request = page.waitForRequest((candidate) => candidate.url().includes('/_serverFn/'));
  await page.goto('/textos');
  return new URL((await request).url()).pathname;
}

test('sem rede de verdade: escolher a ordem cai no aviso, não fica calculando, e "Tentar de novo" ordena', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await makeTexts(page);
  const path = await vocabularyPath(page);
  await page.route(`**${path}*`, (route) => route.abort('failed'));

  await page.goto('/textos');
  await expect(titles(page)).toHaveText(['Difícil', 'Fácil']);
  // Nas outras ordens a falha não se anuncia.
  await expect(page.getByText(/conhecidas/)).toHaveCount(0);
  await expect(retry(page)).toHaveCount(0);

  await context.setOffline(true);
  await page.unroute(`**${path}*`);
  await page.getByRole('button', { name: /^Ordenar:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Mais fáceis primeiro' }).click();
  await expect(failure(page)).toBeVisible();
  await expect(titles(page)).toHaveText(['Difícil', 'Fácil']);

  const failedAgain = page.waitForEvent('requestfailed');
  await retry(page).focus();
  await page.keyboard.press('Enter');
  await failedAgain;
  await expect(failure(page)).toBeVisible();
  await expect(calculating(page)).toHaveCount(0);
  await expect(retry(page)).toBeFocused();
  await checkAxeAndScroll(page, 'falha');
  await capture(page, 'falha');

  await context.setOffline(false);
  await retry(page).click();
  await expect(titles(page)).toHaveText(['Fácil', 'Difícil']);
  await expect(failure(page)).toHaveCount(0);
});

test('a leitura caindo ao voltar à ordem nova não derruba a página, e a espera é anunciada', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await makeTexts(page);
  const path = await vocabularyPath(page);

  // Presa: a ordem escolhida antes dos dados diz que calcula e fica em Recentes.
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${path}*`, async (route) => {
    await gate;
    await route.abort('failed');
  });
  await page.goto('/textos');
  await page.getByRole('button', { name: /^Ordenar:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Mais fáceis primeiro' }).click();
  await expect(calculating(page)).toBeVisible();
  await expect(titles(page)).toHaveText(['Difícil', 'Fácil']);
  await checkAxeAndScroll(page, 'calculando');
  await capture(page, 'calculando');
  release();
  await expect(failure(page)).toBeVisible();

  // Sai da lista e volta: o loader espera a leitura, ela falha, e a lista abre mesmo assim.
  await page.getByRole('link', { name: 'Fácil' }).click();
  await expect(page.getByRole('heading', { name: 'Fácil', level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/ordem=faceis/);
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
  await expect(failure(page)).toBeVisible();
  await expect(titles(page)).toHaveText(['Difícil', 'Fácil']);
});
