import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(resetSettings);
test.afterEach(resetSettings);

const goal = (page: Page) => page.getByRole('group', { name: 'Meta diária' });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu lateral' });

async function open(page: Page) {
  await login(page);
  await page.goto('/ajustes');
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
}

test('C-07: mudar a meta e navegar antes dos 500 ms não perde a mudança', async ({ page }) => {
  await open(page);
  await expect(goal(page)).toContainText('20 min');
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  await expect(goal(page)).toContainText('25 min');
  await page.reload();
  await expect(goal(page)).toContainText('25 min');
});

test('C-07: mudar a meta e clicar em Sair antes dos 500 ms não perde a mudança', async ({ page }) => {
  await open(page);
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.waitForURL(/\/login/);
  await login(page);
  await page.goto('/ajustes');
  await expect(goal(page)).toContainText('25 min');
});

test('C-07: idioma escolhido no Select fica salvo e o aviso aparece e some', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('status')).toHaveText('');
  await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
  await page.getByRole('option', { name: 'Espanhol' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
  await expect(page.getByRole('status')).toHaveText('', { timeout: 5000 });
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Idioma dos textos' })).toHaveText(/Espanhol/);
});

test('C-08: o tema aplica na hora e continua depois de navegar e recarregar', async ({ page, context, baseURL }) => {
  await open(page);
  const html = page.locator('html');
  await page.getByRole('button', { name: 'Escuro' }).click();
  await expect(html).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(html).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true');

  // O servidor já entrega a classe (sem piscar) e ela sobrevive ao recarregamento.
  const served = await (await page.request.get('/ajustes')).text();
  expect(served.match(/<html[^>]*>/)?.[0]).toMatch(/\bdark\b/);
  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);

  await page.getByRole('button', { name: 'Claro' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);
  const cookies = await context.cookies(baseURL ?? '');
  expect(cookies.find((cookie) => cookie.name === 'theme')?.value).toBe('light');
});

test('C-08: escuro → sistema num aparelho escuro mantém a classe depois de navegar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await page.getByRole('button', { name: 'Claro' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await page.getByRole('button', { name: 'Sistema' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('C-09: o HTML do servidor já traz os valores salvos, sem nova busca na hidratação', async ({ page }) => {
  await open(page);
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);

  const served = await (await page.request.get('/ajustes')).text();
  expect(served).toContain('30 min');

  const serverFnCalls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/')) serverFnCalls.push(request.url());
  });
  await page.goto('/ajustes');
  await expect(goal(page)).toContainText('30 min');
  expect(serverFnCalls).toEqual([]);
});

test('abrir o Select no build não viola o CSP e tudo funciona por teclado', async ({ page }) => {
  await open(page);
  const trigger = page.getByRole('combobox', { name: 'Idioma da tradução' });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Inglês' })).toHaveAttribute('data-disabled', '');
  await page.keyboard.press('Escape');
  await goal(page).getByRole('button', { name: 'Menos' }).focus();
  await page.keyboard.press('Enter');
  await expect(goal(page)).toContainText('15 min');
});

test('duas abas: com a tela desatualizada, a última escolha de idioma vale e a meta não trava', async ({
  page,
  context,
}) => {
  await open(page);
  const outra = await context.newPage();
  await outra.goto('/ajustes');
  await expect(outra.getByRole('combobox', { name: 'Idioma da tradução' })).toHaveText(/Português/);

  // B troca a tradução para Espanhol (en → es); A continua mostrando en → pt-BR.
  await outra.getByRole('combobox', { name: 'Idioma da tradução' }).click();
  await outra.getByRole('option', { name: 'Espanhol' }).click();
  await expect(outra.getByRole('status')).toHaveText(/Alterações salvas/);

  // A, desatualizada, escolhe Espanhol para os textos: o par que vale é a última escolha (es → pt-BR).
  await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
  await page.getByRole('option', { name: 'Espanhol' }).click();
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Idioma dos textos' })).toHaveText(/Espanhol/);
  await expect(page.getByRole('combobox', { name: 'Idioma da tradução' })).toHaveText(/Português/);
  await expect(goal(page)).toContainText('25 min');
});

test('C-08: tema Sistema acompanha o aparelho com o app aberto, em outra tela; claro não', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  const html = page.locator('html');
  await page.getByRole('button', { name: 'Sistema' }).click();
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(html).not.toHaveClass(/\bdark\b/);

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).not.toHaveClass(/\bdark\b/);

  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Claro' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).not.toHaveClass(/\bdark\b/);
});

test('C-11: título com 40 px no desktop e 32 px no celular, como no protótipo', async ({ page }) => {
  await open(page);
  const title = page.getByRole('heading', { name: 'Ajustes', level: 1 });
  const size = () => title.evaluate((node) => getComputedStyle(node).fontSize);
  await expect.poll(size).toBe('40px');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(size).toBe('32px');
});
