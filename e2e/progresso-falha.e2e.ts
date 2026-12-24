import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import {
  block,
  blocksLoaded,
  expectStudyTime,
  numbers,
  openProgress,
  periodButton,
  progressTitle,
  resetHistory,
  seedBlocksHistory,
  seedStandardHistory,
  settled,
  tagChip,
} from './support/progress';

test.setTimeout(30_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;

const sidebarLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name });
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });
const staleNotice = (page: Page) => page.getByRole('alert').filter({ hasText: 'Não foi possível carregar' });
const refocus = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

// Abre a tela e devolve o caminho da leitura do Progresso, para o teste derrubar ou segurar só ela.
async function openAndFindRead(page: Page) {
  const response = page.waitForResponse(
    async (item) => item.url().includes('/_serverFn/') && (await item.text().catch(() => '')).includes('hasActivity'),
  );
  await openProgress(page);
  const path = new URL((await response).url()).pathname;
  return (url: URL) => url.pathname === path;
}

// Onde estão os blocos que o aviso não pode empurrar.
async function positions(page: Page) {
  await settled(page);
  return Promise.all(
    [
      progressTitle(page),
      periodButton(page, '30d'),
      numbers(page),
      page.getByRole('region', { name: 'Textos por fase' }),
    ].map((locator) => locator.boundingBox()),
  );
}

test.describe('C-09: falha e rede lenta no Progresso', () => {
  test('a releitura que falha mantém os números e avisa sem mover a página', async ({ page, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    await seedStandardHistory();
    const isRead = await openAndFindRead(page);
    await expectStudyTime(page, '1h05');
    const before = await positions(page);
    await page.route(isRead, (route) => route.abort());
    await refocus(page);
    await expect(staleNotice(page)).toBeVisible();
    await expectStudyTime(page, '1h05');
    expect(await positions(page)).toEqual(before);

    await page.unroute(isRead);
    await retry(page).click();
    await expect(staleNotice(page)).toHaveCount(0);
    await expectStudyTime(page, '1h05');
  });

  test('o pedaço dos três blocos não baixa: aviso, o resto da tela fica, e "Tentar de novo" os traz', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/net::ERR_FAILED|extras-/);
    await seedBlocksHistory();
    const chunk = '**/assets/extras-*.js';
    await page.route(chunk, (route) => route.abort());
    await openProgress(page);
    const failure = page
      .getByRole('alert')
      .filter({ hasText: 'Não foi possível carregar palavras, cards e mais ouvidos.' });
    await expect(failure).toBeVisible();
    await expectStudyTime(page, '1h05');
    await expect(block(page, 'Textos mais ouvidos')).toHaveCount(0);

    await page.unroute(chunk);
    await retry(page).click();
    await blocksLoaded(page);
    await expect(failure).toHaveCount(0);
  });

  test('tag lenta: o chip marca na hora e os números de antes ficam esmaecidos', async ({ page }) => {
    await seedStandardHistory();
    const isRead = await openAndFindRead(page);
    await expectStudyTime(page, '1h05');
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(isRead, async (route) => {
      await held;
      await route.continue();
    });
    await tagChip(page, '#curso').click();
    await expect(tagChip(page, '#curso')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[aria-busy="true"]')).toHaveCSS('opacity', '0.6');
    await expectStudyTime(page, '1h05');
    release();
    await expectStudyTime(page, '35min');
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  });

  test('rede toda fora ao trocar de tag: ficam os números de antes e o aviso', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await seedStandardHistory();
    await openProgress(page);
    await expectStudyTime(page, '1h05');
    const before = await positions(page);
    await context.setOffline(true);
    await tagChip(page, '#curso').click();
    await expect(tagChip(page, '#curso')).toHaveAttribute('aria-pressed', 'true');
    await expect(staleNotice(page)).toBeVisible();
    await expectStudyTime(page, '1h05');
    expect(await positions(page)).toEqual(before);

    await context.setOffline(false);
    await retry(page).click();
    await expectStudyTime(page, '35min');
    await expect(staleNotice(page)).toHaveCount(0);
  });

  test('primeira leitura sem resposta e sem rede: a falha com "Tentar de novo", nunca o esqueleto', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await seedStandardHistory();
    const isRead = await openAndFindRead(page);
    // Recarregar na Hoje esvazia o cache: a próxima ida ao Progresso é a primeira leitura.
    await sidebarLink(page, 'Hoje').click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    const failure = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar o progresso' });
    await page.route(isRead, (route) => route.abort());
    await sidebarLink(page, 'Progresso').click();
    await expect(failure).toBeVisible();
    await expect(numbers(page)).toHaveCount(0);

    // Os arquivos da tela já vieram: agora a rede toda fora.
    await sidebarLink(page, 'Hoje').click();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await page.unroute(isRead);
    await context.setOffline(true);
    await sidebarLink(page, 'Progresso').click();
    await expect(failure).toBeVisible();
    await expect(page.getByRole('status', { name: 'Carregando o progresso' })).toHaveCount(0);

    await context.setOffline(false);
    await retry(page).click();
    await expectStudyTime(page, '1h05');
  });
});
