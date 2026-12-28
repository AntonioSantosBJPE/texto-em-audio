import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { addStudySessionToday, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makePlayables } from './support/playlist';
import { checkAxeAndScroll } from './support/study';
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

// Concluídos com áudio (a revisão) e dois em andamento sem áudio: o destaque, a lista de outros e o cartão da revisão.
async function seed(page: Page) {
  await login(page);
  await makePlayables(
    page,
    [
      { title: 'Axe Feito A', phase: 'done' },
      { title: 'Axe Feito B', phase: 'done' },
    ],
    longMp3('hoje-axe.mp3', 6),
  );
  await makeTodayTexts(page, [
    { title: 'Axe Beta', phase: 'unraveling', listens: 2, minutesAgo: 30 },
    { title: 'Axe Alfa', phase: 'practicing', listens: 3, minutesAgo: 5 },
  ]);
  await addStudySessionToday('Axe Feito A', 14 * 60 + 55, 'practice');
}

test.describe('C-09: axe e rolagem na Hoje (claro e escuro, 1280 e 390 px)', () => {
  test('normal e com a revisão tocando', async ({ page }) => {
    await seed(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Axe Alfa', level: 3 })).toBeVisible();
    await checkAxeAndScroll(page, 'Hoje normal');

    await page.getByRole('button', { name: 'Tocar a revisão' }).click();
    await expect(page.getByRole('button', { name: 'Pausar a revisão' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Player' })).toBeVisible();
    await checkAxeAndScroll(page, 'Hoje com a revisão tocando');
  });

  test('sem nenhum texto', async ({ page }) => {
    await login(page);
    await page.goto('/');
    await expect(page.getByText('Cadastre seu primeiro texto')).toBeVisible();
    await checkAxeAndScroll(page, 'Hoje sem texto');
  });

  test('falha ao abrir e falha ao atualizar', async ({ page, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await makeTodayTexts(page, [{ title: 'Axe Falha', phase: 'practicing', listens: 1 }]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Axe Falha', level: 3 })).toBeVisible();
    await page.route('**/_serverFn/**', (route) => route.abort('failed'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await expect(page.getByRole('alert').getByText('Não foi possível carregar')).toBeVisible();
    await checkAxeAndScroll(page, 'Hoje falha ao atualizar');
  });
});

test.describe('C-09: teclado', () => {
  test('Tab percorre o destaque, as linhas, os círculos, o link e o play da revisão, com foco visível', async ({
    page,
  }) => {
    await seed(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Axe Alfa', level: 3 })).toBeVisible();
    // Os cartões de carimbo chegam à parte: o percurso começa com eles na tela.
    await expect(page.getByRole('region', { name: 'Rumo ao próximo carimbo' })).toBeVisible();

    const stops: string[] = [];
    const unseen: string[] = [];
    for (let press = 0; press < 25; press++) {
      // biome-ignore lint/performance/noAwaitInLoops: o Tab é sequencial por natureza
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (el === null || el.closest('main') === null) return null;
        // O anel pode estar no próprio controle ou no cartão que o contém (`has-[:focus-visible]`).
        const ringed = [el, el.closest('li'), el.closest('div.relative')].some((node) => {
          if (node === null) return false;
          const style = getComputedStyle(node);
          return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
        });
        return { name: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '', ringed };
      });
      if (stop === null) continue;
      stops.push(stop.name);
      if (!stop.ringed) unseen.push(stop.name);
      if (stop.name === 'Tocar a revisão') break;
    }
    expect(stops).toEqual([
      'Praticar',
      'Axe Beta',
      'Desvendar Axe Beta',
      'Ver conquistas',
      'Concluídos',
      'Tocar a revisão',
    ]);
    expect(unseen, 'controles sem anel de foco').toEqual([]);

    // O play da revisão responde ao teclado e vira Pausar.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Pausar a revisão' })).toBeVisible();
  });
});
