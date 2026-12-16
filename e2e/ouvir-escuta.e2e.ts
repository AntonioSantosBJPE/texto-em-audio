import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { readListens, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makePlayables, panel } from './support/playlist';

test.setTimeout(90_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;
const isListen = (route: { request: () => { postData: () => string | null } }) =>
  route.request().postData()?.includes('listenedAt') === true;

// Com a rede fora só para o envio da escuta: o resto do app (e o áudio) segue.
const cutListens = (page: Page) =>
  page.route('**/_serverFn/**', (route) => (isListen(route) ? route.abort('failed') : route.continue()));
const comesBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

// Quantas escutas esperam no aparelho para ir ao servidor.
const queued = (page: Page) =>
  page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith('tea.listen-queue.v1.'))
      .reduce((total, [, value]) => total + (JSON.parse(value) as unknown[]).length, 0),
  );

// Dois textos de 3 s: a fila inteira toca em poucos segundos, com áudio de verdade.
async function openQueue(page: Page) {
  await login(page);
  await makePlayables(page, [
    { title: 'Escuta A', phase: 'practicing' },
    { title: 'Escuta B', phase: 'mastering' },
  ]);
  await page.goto('/ouvir?fases=praticando,dominando&embaralhar=nao');
  await expect(panel(page).getByText('Pronto para tocar')).toBeVisible();
}

test.describe('C-06: a escuta da playlist', () => {
  test('cada faixa que termina conta uma escuta com origem playlist e a fase do texto', async ({ page }) => {
    await openQueue(page);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect.poll(() => readListens(), { timeout: 30_000 }).toHaveLength(2);
    expect(await readListens()).toEqual([
      { title: 'Escuta A', source: 'playlist', phase: 'practicing' },
      { title: 'Escuta B', source: 'playlist', phase: 'mastering' },
    ]);
    await expect(panel(page).getByRole('button', { name: 'Tocar', exact: true })).toBeVisible();
  });

  test('pular a faixa antes do fim não conta; só a que terminou', async ({ page }) => {
    await openQueue(page);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(panel(page).getByText('Tocando · 2 de 2')).toBeVisible();
    await expect.poll(() => readListens(), { timeout: 30_000 }).toHaveLength(1);
    expect((await readListens()).map((row) => row.title)).toEqual(['Escuta B']);
  });

  test('sem rede a escuta fica no aparelho e chega uma vez só quando a rede volta', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await openQueue(page);
    await cutListens(page);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect.poll(() => queued(page), { timeout: 30_000 }).toBe(2);
    expect(await readListens()).toEqual([]);

    // Recarregar com a fila cheia não perde nada.
    await page.reload();
    expect(await queued(page)).toBe(2);
    expect(await readListens()).toEqual([]);

    await page.unroute('**/_serverFn/**');
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.postData()?.includes('listenedAt') === true) sent.push(request.url());
    });
    await comesBack(page);
    await expect.poll(() => readListens(), { timeout: 15_000 }).toHaveLength(2);
    await expect.poll(() => queued(page)).toBe(0);
    await comesBack(page);
    expect((await readListens()).map((row) => `${row.title}:${row.source}`)).toEqual([
      'Escuta A:playlist',
      'Escuta B:playlist',
    ]);
    // Cada escuta foi enviada uma vez só, mesmo com um segundo aviso de rede.
    expect(sent).toHaveLength(2);
  });
});
