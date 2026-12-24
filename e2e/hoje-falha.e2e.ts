import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makeTodayTexts } from './support/today';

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
const SERVER_FNS = '**/_serverFn/**';
const retry = (page: Page) => page.getByRole('button', { name: 'Tentar de novo' });

// Abre a Hoje pelo cliente (o link do menu): é aí que o loader roda no navegador, onde a rede do teste manda.
async function openFromTexts(page: Page) {
  await page.goto('/textos');
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
}
const goToday = (page: Page) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Hoje' }).click();

test.describe('C-07: carregando e falha', () => {
  test('carregando: o esqueleto aparece enquanto a leitura demora e some quando ela chega', async ({ page }) => {
    await login(page);
    await makeTodayTexts(page, [{ title: 'Falha Esqueleto', phase: 'practicing', listens: 1 }]);
    await openFromTexts(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // A primeira chamada da navegação é a da sessão (beforeLoad); a seguinte é a da Hoje, a que o teste segura.
    let calls = 0;
    await page.route(SERVER_FNS, async (route) => {
      calls += 1;
      if (calls > 1) await gate;
      await route.continue().catch(() => undefined);
    });
    await goToday(page);
    const skeleton = page.getByRole('status', { name: 'Carregando a Hoje' });
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveAttribute('aria-busy', 'true');
    release();
    await expect(page.getByRole('heading', { name: 'Falha Esqueleto', level: 3 })).toBeVisible();
    await expect(skeleton).toHaveCount(0);
  });

  test('falha ao abrir: "Não foi possível carregar" e o "Tentar de novo" traz a tela quando a rede volta', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await makeTodayTexts(page, [{ title: 'Falha Abrir', phase: 'practicing', listens: 1 }]);
    await openFromTexts(page);
    let calls = 0;
    await page.route(SERVER_FNS, (route) => {
      calls += 1;
      return calls === 1 ? route.continue() : route.abort('failed');
    });
    await goToday(page);
    await expect(page.getByRole('alert').getByText('Não foi possível carregar')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await expect(retry(page)).toBeVisible();

    // Foco só se prova no navegador de verdade: falhando de novo fica no botão; dando certo vai para a região da tela.
    await retry(page).focus();
    const failedAgain = page.waitForEvent('requestfailed');
    await page.keyboard.press('Enter');
    await failedAgain;
    await expect(retry(page)).toBeFocused();

    await page.unroute(SERVER_FNS);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Falha Abrir', level: 3 })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('falha ao atualizar: o conteúdo fica, o aviso aparece no topo e o botão o tira quando a rede volta', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await makeTodayTexts(page, [{ title: 'Falha Atualizar', phase: 'practicing', listens: 1 }]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Falha Atualizar', level: 3 })).toBeVisible();

    // Rota abortada: a falha de rede com o navegador "online" (o caso offline de verdade tem teste próprio abaixo).
    await page.route(SERVER_FNS, (route) => route.abort('failed'));
    // Voltar à aba (visibilitychange) é o gatilho da releitura (C-06); sem rede ela falha.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    const notice = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar' });
    await expect(notice).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Falha Atualizar', level: 3 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Praticar' })).toBeVisible();

    await retry(page).focus();
    const failedAgain = page.waitForEvent('requestfailed');
    await page.keyboard.press('Enter');
    await failedAgain;
    await expect(retry(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(retry(page)).toBeFocused();

    await page.unroute(SERVER_FNS);
    await page.keyboard.press('Enter');
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Falha Atualizar', level: 3 })).toBeVisible();
  });

  // Rede realmente fora (`navigator.onLine` falso): sem `networkMode: 'always'` o Query pausa a leitura e a tela fica
  // no esqueleto, sem falha nem botão.
  test('sem rede de verdade ao abrir: falha com "Tentar de novo" em vez do esqueleto eterno', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await makeTodayTexts(page, [{ title: 'Offline Abrir', phase: 'practicing', listens: 1 }]);
    // A Hoje abre uma vez antes (os arquivos da tela vêm do cache); sem eles, offline, o navegador recarrega a página.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Offline Abrir', level: 3 })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Menu lateral' })
      .getByRole('link', { name: 'Textos', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    // A rede cai antes do clique: o navegador já está offline quando a consulta nasce (é aí que o Query a pausava). A
    // conferência da sessão falha junto, sem segurar a troca de tela.
    await context.setOffline(true);
    await goToday(page);
    await expect(page.getByRole('alert').getByText('Não foi possível carregar')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Carregando a Hoje' })).toHaveCount(0);
    await expect(retry(page)).toBeVisible();

    await context.setOffline(false);
    await retry(page).click();
    await expect(page.getByRole('heading', { name: 'Offline Abrir', level: 3 })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('sem rede de verdade ao voltar à aba: a faixa aparece no topo e o conteúdo fica', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await makeTodayTexts(page, [{ title: 'Offline Atualizar', phase: 'practicing', listens: 1 }]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Offline Atualizar', level: 3 })).toBeVisible();

    await context.setOffline(true);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    const notice = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar' });
    await expect(notice).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Offline Atualizar', level: 3 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Praticar' })).toBeVisible();

    await context.setOffline(false);
    await retry(page).click();
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Offline Atualizar', level: 3 })).toBeVisible();
  });
});
