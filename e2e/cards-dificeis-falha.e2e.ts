import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { capture, hardSentences, train } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { expectSentence, pathOf } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|dynamically imported module|\/_serverFn\//;
const failure = (page: Page) => page.getByText('Não foi possível carregar as frases difíceis.');
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });
const skeleton = (page: Page) => page.getByRole('status', { name: 'Carregando as frases difíceis' });
const line = (page: Page) => page.getByRole('link', { name: /^Frases difíceis/ });
const rows = (page: Page) => page.locator('main li[data-sentence]');

// A lista abre uma vez antes, para os arquivos dela virem do cache; a volta a Cards é o ponto de onde se derruba a rede.
async function start(page: Page) {
  await login(page);
  await hardSentences(page);
  await page.goto('/cards');
  await line(page).click();
  await expect(train(page, 3)).toBeVisible();
  await page.getByRole('link', { name: 'Cards', exact: true }).last().click();
  await expect(line(page)).toHaveText('Frases difíceis3');
  await page.waitForLoadState('networkidle');
}

test('sem rede de verdade ao abrir a lista: falha com "Tentar de novo", que recupera (C-08)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  await context.setOffline(true);
  await line(page).click();
  await expect(failure(page)).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);
  await checkAxeAndScroll(page, 'frases difíceis sem rede');
  await capture(page, 'lista-falha');
  await context.setOffline(false);
  await retry(page).click();
  await expect(rows(page)).toHaveCount(3);
});

test('com a leitura abortada: falha no lugar e "Tentar de novo" (C-08)', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  const block = '**/_serverFn/**';
  await page.route(block, (route) => route.abort());
  await line(page).click();
  await expect(failure(page)).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);
  await page.unroute(block);
  await retry(page).click();
  await expect(rows(page)).toHaveCount(3);
});

test('só a quantidade falha: a linha vira só o link e Cards segue usável (C-08)', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  let blocked = 0;
  // As server functions não se distinguem pela URL: a quantidade é a resposta curta que traz `count`.
  await page.route('**/_serverFn/**', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.length < 600 && body.includes('"count"')) {
      blocked += 1;
      return route.abort();
    }
    await route.fulfill({ response, body });
  });
  await page.goto('/cards');
  await expect(page.getByRole('link', { name: /^Revisar \d+ cards?$/ })).toBeVisible();
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await expect(line(page)).toHaveText('Frases difíceis');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await capture(page, 'cards-sem-quantidade');
  await line(page).click();
  await expect(rows(page)).toHaveCount(3);
});

test('sem rede na lista aberta: filtro, tradução e a volta funcionam, e Ouvir avisa na linha (C-08)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await start(page);
  await line(page).click();
  await expect(rows(page)).toHaveCount(3);
  await page.waitForLoadState('networkidle');

  await rows(page).nth(1).getByRole('button', { name: 'Abrir no texto' }).click();
  await expectSentence(page, 3);
  await context.setOffline(true);
  await page.goBack();
  await expect(rows(page)).toHaveCount(3);
  await expect(failure(page)).toHaveCount(0);
  await expect(rows(page).nth(1).getByRole('button', { name: 'Abrir no texto' })).toBeFocused();

  await page.getByRole('group', { name: 'Escopo' }).getByRole('button', { name: '#viagem' }).click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page).nth(1).getByRole('button', { name: 'Ver tradução' }).click();
  await expect(rows(page).nth(1).getByText('Tradução 3.')).toBeVisible();
  await rows(page).nth(1).getByRole('button', { name: 'Ouvir' }).click();
  await expect(rows(page).nth(1).getByText('Não foi possível tocar esta frase.')).toBeVisible();
  await expect(rows(page).nth(0).getByText('Não foi possível tocar esta frase.')).toHaveCount(0);
  await checkAxeAndScroll(page, 'falha ao tocar na lista');
  await capture(page, 'lista-falha-ouvir');
});

test('abrir no texto sem o Desvendar baixado: aviso no lugar, sem perder a lista (C-06, C-08)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await hardSentences(page);
  const chunk = '**/assets/textos._textId.desvendar-*.js';
  let blocked = 0;
  await page.route(chunk, (route) => {
    blocked += 1;
    return route.abort();
  });
  await page.goto('/cards/dificeis');
  await expect(rows(page)).toHaveCount(3);
  await page.waitForLoadState('networkidle');
  expect(blocked).toBeGreaterThan(0);
  const open = rows(page).nth(2).getByRole('button', { name: 'Abrir no texto' });
  const textFailure = page.getByText('Não foi possível carregar o texto');

  await context.setOffline(true);
  await open.click();
  await expect(textFailure).toBeVisible();
  expect(pathOf(page)).toBe('/cards/dificeis');
  await checkAxeAndScroll(page, 'sem o pedaço do Desvendar, da lista');
  await page.getByRole('button', { name: 'Voltar às frases difíceis' }).click();
  await expect(open).toBeFocused();
  await expect(rows(page)).toHaveCount(3);

  await open.click();
  await expect(textFailure).toBeVisible();
  await context.setOffline(false);
  await page.unroute(chunk);
  await retry(page).click();
  await expectSentence(page, 1);
  await page.goBack();
  await expect(open).toBeFocused();
});
