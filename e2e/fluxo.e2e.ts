import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const EDIT_URL = /\/textos\/([0-9a-f-]{36})\/editar$/;
const BODY = 'Every morning, Nina walks to the bakery. She buys two rolls! Then she sits by the window.';

async function register(page: Page, title: string, body: string) {
  await page.goto('/textos/novo');
  await page.getByRole('textbox', { name: 'Título' }).fill(title);
  await page.getByRole('textbox', { name: 'Texto completo' }).fill(body);
  await page.getByRole('button', { name: 'Dividir em frases' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('status')).toHaveText('Salvo');
}

test('C-19: cadastrar, dividir, salvar, recarregar, ver na lista e reabrir (sem erro de CSP no console)', async ({
  page,
}) => {
  await login(page);
  await page.goto('/textos');
  await page.getByRole('link', { name: 'Novo texto' }).click();
  await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
  await page.getByRole('textbox', { name: 'Título' }).fill('The Corner Bakery');
  await page.getByRole('textbox', { name: 'Texto completo' }).fill(BODY);
  await page.getByRole('button', { name: 'Dividir em frases' }).click();
  await expect(page.getByRole('button', { name: /^03 Then she sits/ })).toBeVisible();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('status')).toHaveText('Salvo');

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('The Corner Bakery');
  await expect(page.getByRole('button', { name: /^03 Then she sits/ })).toBeVisible();

  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page).toHaveURL(/\/textos$/);
  const card = page.getByRole('listitem').filter({ hasText: 'The Corner Bakery' });
  await expect(card).toContainText('001');
  await expect(card).toContainText('3 frases');

  await page.getByRole('link', { name: 'The Corner Bakery' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('The Corner Bakery');
  await expect(page.getByRole('button', { name: /^03 Then she sits/ })).toBeVisible();
});

test('C-19: texto novo traz os idiomas escolhidos em Ajustes', async ({ page }) => {
  await login(page);
  await page.goto('/ajustes');
  await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
  await page.getByRole('option', { name: 'Espanhol' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
  await page.goto('/textos/novo');
  await expect(page.getByRole('combobox', { name: 'Idioma do texto' })).toHaveText(/Espanhol/);
  await expect(page.getByRole('combobox', { name: 'Tradução para' })).toHaveText(/Português/);
});

for (const theme of ['light', 'dark'] as const) {
  test(`C-21: axe sem violações na lista e no cadastro (${theme})`, async ({ page, context, baseURL }) => {
    await login(page);
    await register(page, 'The Corner Bakery', BODY);
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL ?? '' }]);
    const editUrl = page.url();

    await page.goto('/textos');
    await expect(page.getByRole('link', { name: 'The Corner Bakery' })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.goto('/textos/novo');
    await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.goto(editUrl);
    await expect(page.getByRole('button', { name: /^03 Then she sits/ })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
}

test.describe('celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('C-21: lista, cadastro e edição sem rolagem horizontal', async ({ page }) => {
    await login(page);
    await register(page, 'The Corner Bakery with a rather long title to test wrapping on small screens', BODY);
    const editUrl = page.url();
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    await page.goto('/textos');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    expect(await fits()).toBe(true);
    await page.goto('/textos/novo');
    await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
    expect(await fits()).toBe(true);
    await page.goto(editUrl);
    await expect(page.getByRole('button', { name: /^03 Then she sits/ })).toBeVisible();
    expect(await fits()).toBe(true);
  });
});
