import type { BrowserContext, Page } from '@playwright/test';
import { login } from './support/auth';
import { resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { isSamePage, markPage, menuScreensLoaded, openFromMenu } from './support/session';
import { createText } from './support/texts';

// 1.11b, C-14: sem rede ou sem servidor, nenhuma troca de tela recarrega a página (que cairia na tela "sem conexão" do
// navegador), tenha a tela de destino sido visitada ou não.

const FAILURES = /Failed to load resource|net::ERR|Failed to fetch|error loading dynamically|Importing a module/;

const menuLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name, exact: true });

const networkOff = (_page: Page, context: BrowserContext) => context.setOffline(true);

// O navegador se diz online, e nada chega: nem server function, nem pedaço, nem documento.
const serverOff = (page: Page) => page.route('**/*', (route) => route.abort('connectionrefused'));

test.afterEach(async () => {
  await resetTexts();
});

const networkOn = (_page: Page, context: BrowserContext) => context.setOffline(false);
const serverOn = (page: Page) => page.unroute('**/*');

for (const [name, cut, restore] of [
  ['a rede fora', networkOff, networkOn],
  ['o servidor fora', serverOff, serverOn],
] as const) {
  test.describe(`com ${name}`, () => {
    test('as telas do menu, visitadas ou não, abrem dentro do app', async ({ page, context, consoleGuard }) => {
      consoleGuard.allow(FAILURES);
      await login(page);
      await openFromMenu(page, 'Textos');
      await menuScreensLoaded(page);
      await markPage(page);
      await cut(page, context);
      // Ajustes e Ouvir nunca foram abertas; Hoje e Textos, sim.
      for (const screen of ['Ajustes', 'Ouvir', 'Hoje', 'Textos']) {
        // biome-ignore lint/performance/noAwaitInLoops: a navegação é sequencial por natureza
        await menuLink(page, screen).click();
        await expect(menuLink(page, screen)).toHaveAttribute('aria-current', 'page');
        expect(await isSamePage(page), `recarregou ao abrir ${screen}`).toBe(true);
      }
    });

    // O editor é a peça que falha no lugar (`failsInPlace`): a troca não espera a sessão, e o código que não chega vira o
    // erro do cadastro, dentro do app. Sem a opção, a falha da sessão tomaria o app inteiro; com o componente preguiçoso
    // do roteador, a página recarregaria.
    test('o primeiro "Novo texto" mostra a falha do cadastro dentro do app, sem recarregar', async ({
      page,
      context,
      consoleGuard,
    }) => {
      consoleGuard.allow(FAILURES);
      await login(page);
      await openFromMenu(page, 'Textos');
      await menuScreensLoaded(page);
      await markPage(page);
      await cut(page, context);
      await page.getByRole('main').getByRole('link', { name: /Novo/ }).first().click();
      await expect(page.getByRole('alert')).toContainText('Não foi possível carregar o texto');
      await expect(menuLink(page, 'Textos')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await isSamePage(page)).toBe(true);

      // Com a rede de volta, "Tentar de novo" abre o editor no lugar do erro, sem recarregar.
      await restore(page, context);
      await page.getByRole('button', { name: 'Tentar de novo' }).click();
      await expect(page.getByRole('textbox', { name: 'Título' })).toBeVisible();
      expect(await isSamePage(page)).toBe(true);
    });

    test('uma tela nunca visitada fora do menu mostra a falha, sem recarregar', async ({
      page,
      context,
      consoleGuard,
    }) => {
      consoleGuard.allow(FAILURES);
      await login(page);
      await createText(page, 'Sem rede');
      await page.goto('/textos');
      await menuScreensLoaded(page);
      await markPage(page);
      await cut(page, context);
      await page.getByRole('link', { name: /Sem rede/ }).click();
      await expect(page.getByRole('alert')).toContainText('Não foi possível carregar a página');
      // A falha é da tela: o menu continua.
      await expect(menuLink(page, 'Textos')).toBeVisible();
      expect(await isSamePage(page)).toBe(true);

      // De volta, "Tentar de novo" abre a tela sem recarregar: recarregar pararia o que estivesse tocando.
      await context.setOffline(false);
      await page.unrouteAll();
      await page.getByRole('button', { name: 'Tentar de novo' }).click();
      await expect(page.getByRole('heading', { name: 'Sem rede', level: 1 })).toBeVisible();
      expect(await isSamePage(page), 'recarregou ao tentar de novo').toBe(true);
    });
  });
}
