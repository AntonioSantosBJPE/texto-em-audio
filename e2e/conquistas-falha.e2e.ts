import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { expect, test } from './support/fixtures';
import { resetHistory, seedHistory } from './support/progress';
import { lastStamp, nextStamp, sideLink, threeStampsHistory } from './support/stamps';

test.setTimeout(60_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const SERVER_FNS = '**/_serverFn/**';
const title = (page: Page) => page.getByRole('heading', { name: 'Conquistas', level: 1 });
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });
// A conferência dos carimbos é `POST` (grava); a leitura da Hoje é `GET` e continua passando.
const abortSync = (page: Page) =>
  page.route(SERVER_FNS, (route) => (route.request().method() === 'POST' ? route.abort('failed') : route.continue()));
const seen = threeStampsHistory('seen');

test.describe('3.2 C-10: falha dos carimbos', () => {
  test('rota abortada: a Hoje segue inteira sem os cartões, e a Conquistas pede para tentar de novo', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await seedHistory(seen);
    await login(page, '/login?redirect=%2Fprogresso');
    await abortSync(page);
    const failed = page.waitForEvent('requestfailed');
    await sideLink(page, 'Hoje').click();
    await failed;
    await expect(page.getByRole('progressbar', { name: 'Meta do dia' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Carimbo Base', level: 3 })).toBeVisible();
    await expect(lastStamp(page)).toHaveCount(0);
    await expect(nextStamp(page)).toHaveCount(0);

    await sideLink(page, 'Progresso').click();
    await page.getByRole('main').getByRole('link', { name: 'Conquistas' }).click();
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar as conquistas');
    await expect(title(page)).toBeVisible();
    await page.unroute(SERVER_FNS);
    await retry(page).click();
    await expect(page.getByText('de 16 carimbos')).toBeVisible();
  });

  test('sem rede, sem dado: a falha com "Tentar de novo", não o esqueleto para sempre', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await seedHistory(seen);
    // O Progresso baixa o pedaço da Conquistas antes; a rede cai antes do clique.
    await login(page, '/login?redirect=%2Fprogresso');
    await expect(page.getByRole('heading', { name: 'Progresso', level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await page.getByRole('main').getByRole('link', { name: 'Conquistas' }).click();
    await expect(page.getByRole('alert')).toContainText('Não foi possível carregar as conquistas');
    await expect(retry(page)).toBeVisible();
    await context.setOffline(false);
    await retry(page).click();
    await expect(page.getByText('de 16 carimbos')).toBeVisible();
  });

  test('sem rede, com dado: a Hoje mantém o cartão e a Conquistas, os carimbos com o aviso', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await seedHistory(seen);
    await login(page);
    await lastStamp(page).getByRole('link', { name: 'Ver conquistas' }).click();
    await expect(page.getByText('de 16 carimbos')).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Hoje' }).click();
    await expect(lastStamp(page)).toBeVisible();
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    await expect(lastStamp(page)).toBeVisible();
    await lastStamp(page).getByRole('link', { name: 'Ver conquistas' }).click();
    await expect(title(page)).toBeVisible();
    await expect(page.getByRole('alert').filter({ has: retry(page) })).toBeVisible();
    await expect(page.locator('[data-stamp]')).toHaveCount(16);
    await context.setOffline(false);
    await retry(page).click();
    await expect(page.getByRole('alert').filter({ has: retry(page) })).toHaveCount(0);
  });
});
