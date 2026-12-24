import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { expect, test } from './support/fixtures';

const ITEMS = [
  { label: 'Hoje', path: '/' },
  { label: 'Textos', path: '/textos' },
  { label: 'Palavras', path: '/palavras' },
  { label: 'Ouvir', path: '/ouvir' },
] as const;
const AJUSTES = { label: 'Ajustes', path: '/ajustes' } as const;

async function walk(page: Page, navName: string, items: readonly { label: string; path: string }[]) {
  const nav = page.getByRole('navigation', { name: navName });
  await expect(nav).toBeVisible();
  for (const { label, path } of items) {
    // biome-ignore lint/performance/noAwaitInLoops: a navegação é sequencial por natureza
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.getByRole('heading', { name: label, level: 1 })).toBeVisible();
    await expect(nav.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
  }
}

test('desktop: navega pelos seis itens do menu lateral e a barra inferior fica escondida', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('navigation', { name: 'Barra inferior' })).toBeHidden();
  await walk(page, 'Menu lateral', [...ITEMS, AJUSTES]);
});

test.describe('celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('navega pelos cinco itens da barra inferior e abre os Ajustes pelo topo da Hoje', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('navigation', { name: 'Menu lateral' })).toBeHidden();
    await walk(page, 'Barra inferior', ITEMS);
    const bar = page.getByRole('navigation', { name: 'Barra inferior' });
    await expect(bar.getByRole('link', { name: 'Ajustes' })).toHaveCount(0);
    await bar.getByRole('link', { name: 'Hoje' }).click();
    await page.getByRole('main').getByRole('link', { name: 'Ajustes' }).click();
    await expect(page).toHaveURL((url) => url.pathname === AJUSTES.path);
    await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
  });
});

test('recolher o menu persiste depois de recarregar', async ({ page }) => {
  await login(page);
  const nav = page.getByRole('navigation', { name: 'Menu lateral' });
  await expect(nav).toHaveAttribute('data-collapsed', 'false');
  await nav.getByRole('button', { name: 'Recolher menu' }).click();
  await expect(nav).toHaveAttribute('data-collapsed', 'true');

  await page.reload();
  await expect(nav).toHaveAttribute('data-collapsed', 'true');
  await expect(nav.getByRole('button', { name: 'Expandir menu' })).toBeVisible();

  await nav.getByRole('button', { name: 'Expandir menu' }).click();
  await page.reload();
  await expect(nav).toHaveAttribute('data-collapsed', 'false');
});

test('tema por cookie vem no HTML do servidor, sem piscar', async ({ page, context, baseURL }) => {
  await login(page);
  const html = async () => (await page.request.get('/')).text();
  const htmlTag = (text: string) => text.match(/<html[^>]*>/)?.[0] ?? '';

  await context.addCookies([{ name: 'theme', value: 'dark', url: baseURL ?? '' }]);
  expect(htmlTag(await html())).toMatch(/class="[^"]*\bdark\b/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);

  await context.addCookies([{ name: 'theme', value: 'light', url: baseURL ?? '' }]);
  expect(htmlTag(await html())).not.toMatch(/\bdark\b/);
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
});
