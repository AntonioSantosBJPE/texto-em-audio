import type { Page, Route } from '@playwright/test';
import { expect } from './fixtures';

const SERVER_FNS = '**/_serverFn/**';
const menu = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name });

export async function openFromMenu(page: Page, name: 'Hoje' | 'Textos' | 'Ouvir' | 'Ajustes') {
  await menu(page, name).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

// Retém a conferência da sessão. O endereço dela se aprende numa troca de tela: é a primeira chamada (o `beforeLoad` sai
// antes dos loaders). Depois retém só esse endereço, então os dados da tela e as filas do aparelho seguem.
export async function holdSessionCheck(page: Page) {
  const first = page.waitForRequest((request) => request.url().includes('/_serverFn/'));
  await openFromMenu(page, 'Ouvir');
  const path = new URL((await first).url()).pathname;
  const held: Route[] = [];
  await page.route(SERVER_FNS, async (route) => {
    if (new URL(route.request().url()).pathname === path) held.push(route);
    else await route.continue().catch(() => undefined);
  });
  return {
    held: () => held.length,
    release: async () => {
      await Promise.all(held.splice(0).map((route) => route.continue()));
      await page.unroute(SERVER_FNS);
    },
  };
}

// Anota se a tela de erro sem menu (ou a de erro de rota) apareceu em algum instante, mesmo que já tenha sumido.
export async function watchLoadError(page: Page) {
  await page.evaluate(() => {
    const seen = () => {
      if (document.body.textContent?.includes('Não foi possível carregar')) {
        (window as unknown as { __loadError: boolean }).__loadError = true;
      }
    };
    seen();
    new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { __loadError?: boolean }).__loadError === true);
}
