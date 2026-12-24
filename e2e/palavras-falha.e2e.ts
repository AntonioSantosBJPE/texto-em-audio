import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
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
const row = (page: Page, term: string) => page.locator(`#word-row-${term}`);
const chosen = (page: Page) => page.getByRole('group', { name: 'Status' }).getByRole('button', { pressed: true });
const saved = (page: Page) => page.getByText('salvo', { exact: true });
const menu = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name, exact: true });

async function seed(page: Page) {
  await login(page);
  await createText(page, 'Falha nas palavras', { body: 'The uncle is happy.' });
}

test('sem rede de verdade ao abrir: falha com "Tentar de novo", e a lista volta com a rede', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await seed(page);
  // A tela abre uma vez antes: sem os arquivos dela, offline, o navegador recarrega a página.
  await page.goto('/palavras');
  await expect(row(page, 'uncle')).toBeVisible();
  await menu(page, 'Textos').click();
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
  await context.setOffline(true);
  await menu(page, 'Palavras').click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar as palavras');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(row(page, 'uncle')).toBeVisible();
});

test('C-08: sem rede a escolha fica na tela e na outra aba, e é entregue quando a rede volta', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await seed(page);
  await page.goto('/palavras/uncle');
  await expect(page.getByRole('textbox', { name: 'Anotação' })).toBeVisible();
  const other = await context.newPage();
  await other.goto('/palavras/uncle');
  await expect(chosen(other)).toHaveText('Nova');

  await context.setOffline(true);
  await page.keyboard.press('3');
  await expect(chosen(page)).toHaveText('Conhecida');
  await expect(chosen(other)).toHaveText('Conhecida');
  await expect(row(page, 'uncle')).toContainText('conhecida');
  await expect(saved(page)).toHaveCount(0);

  await context.setOffline(false);
  await expect(saved(page)).toBeVisible({ timeout: 20_000 });
  await expect(chosen(page)).toHaveText('Conhecida');
  await expect(chosen(other)).toHaveText('Conhecida');
  await other.close();
  await page.reload();
  await expect(chosen(page)).toHaveText('Conhecida');
});

test('rota abortada no detalhe: a anotação e as frases oferecem nova tentativa, sem campo vazio por cima', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await seed(page);
  await page.goto('/palavras');
  await expect(row(page, 'uncle')).toBeVisible();
  // A primeira chamada da navegação é a da sessão (beforeLoad); as da palavra vêm depois.
  let calls = 0;
  await page.route('**/_serverFn/**', (route) => {
    calls += 1;
    return calls === 1 ? route.continue() : route.abort('failed');
  });
  await row(page, 'uncle').click();
  await expect(page.getByText('Não foi possível carregar a anotação.')).toBeVisible();
  await expect(page.getByText('Não foi possível carregar as frases.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Anotação' })).toHaveCount(0);
  await page.unroute('**/_serverFn/**');
  await page.getByRole('button', { name: 'Tentar de novo' }).first().click();
  await expect(page.getByRole('textbox', { name: 'Anotação' })).toBeVisible();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('button', { name: 'Ouvir' })).toBeVisible();
});
