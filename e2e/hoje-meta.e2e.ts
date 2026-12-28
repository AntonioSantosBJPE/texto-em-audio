import type { Locator, Page } from '@playwright/test';
import { login } from './support/auth';
import { expect, test } from './support/fixtures';
import { resetHistory, seedHistory } from './support/progress';
import { makeTodayTexts } from './support/today';
import { goalBand, goalHistory, goalRegion } from './support/today-goal';

test.setTimeout(30_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

test.describe('3.2 C-01 e C-02: meta e ofensiva na Hoje', () => {
  test('a Hoje mostra a ofensiva, o recorde, a onda e a semana, com os números do Progresso', async ({ page }) => {
    await seedHistory(goalHistory({ streak: 3, today: 12 }));
    await login(page);
    await page.goto('/');
    await expect(goalRegion(page)).toHaveAttribute('value', '12');
    await expect(page.getByText('faltam 8 min')).toBeVisible();
    await expect(page.getByText('seguidos batendo a meta')).toBeVisible();
    await expect(page.getByText('Recorde: 3 dias')).toBeVisible();
    await expect(page.getByRole('img', { name: /^Últimos 30 dias: meta batida em 3\. Hoje, 12 de 20/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Esta semana\./ })).toBeVisible();

    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Progresso' }).click();
    const stat = (label: string) => page.getByRole('listitem').filter({ hasText: label });
    await expect(stat('ofensiva atual')).toHaveText('3ofensiva atual');
    await expect(stat('maior ofensiva')).toHaveText('3maior ofensiva');
  });

  test('conta sem estudo: zero dias e o convite para começar', async ({ page }) => {
    await login(page);
    await page.goto('/');
    await expect(page.getByText('Bata a meta hoje para começar.')).toBeVisible();
    await expect(page.getByText(/^Recorde:/)).toHaveCount(0);
  });
});

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('elemento sem caixa na tela');
  return { left: found.x, right: found.x + found.width, top: found.y, bottom: found.y + found.height };
};
const goalParts = async (page: Page) => ({
  minutes: await box(goalRegion(page)),
  wave: await box(page.getByRole('img', { name: /^Últimos/ })),
  streak: await box(page.getByText('seguidos batendo a meta')),
});
const sideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe('3.2: disposição do card da meta', () => {
  test('em 1280, minutos, onda e ofensiva lado a lado; em 390, empilhados', async ({ page }) => {
    await seedHistory(goalHistory({ streak: 3, today: 12 }));
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);
    await page.goto('/');
    await expect(goalRegion(page)).toBeVisible();
    const wide = await goalParts(page);
    expect(wide.minutes.right, 'minutos antes da onda').toBeLessThanOrEqual(wide.wave.left);
    expect(wide.wave.right, 'onda antes da ofensiva').toBeLessThanOrEqual(wide.streak.left);
    for (const part of [wide.minutes, wide.streak]) {
      expect(part.top, 'na mesma faixa vertical').toBeLessThan(wide.wave.bottom);
      expect(part.bottom, 'na mesma faixa vertical').toBeGreaterThan(wide.wave.top);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const narrow = await goalParts(page);
    expect(narrow.minutes.bottom, 'a onda abaixo dos minutos').toBeLessThanOrEqual(narrow.wave.top);
    expect(narrow.streak.bottom, 'a onda abaixo da ofensiva').toBeLessThanOrEqual(narrow.wave.top);
  });

  test('com o menu aberto em telas estreitas, sem rolagem lateral', async ({ page }) => {
    await page.setViewportSize({ width: 621, height: 800 });
    await login(page);
    await makeTodayTexts(page, [
      { title: 'Meta Andamento Um', phase: 'practicing', listens: 3, minutesAgo: 5 },
      { title: 'Meta Andamento Dois', phase: 'unraveling', listens: 2, minutesAgo: 30 },
      { title: 'Meta Andamento Três', phase: 'practicing', listens: 1, minutesAgo: 60 },
    ]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Outros em andamento' })).toBeVisible();
    for (const width of [621, 700, 768, 900, 1024]) {
      // biome-ignore lint/performance/noAwaitInLoops: uma largura de cada vez, na mesma aba
      await page.setViewportSize({ width, height: 800 });
      expect(await sideScroll(page), `${width} px`).toBeLessThanOrEqual(0);
      // Sem rolagem não basta: a lista também não pode invadir a margem da página.
      const overflow = await page.getByRole('main').evaluate((main) => {
        const edge = main.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(main).paddingRight);
        return Math.max(...[...main.querySelectorAll('li')].map((item) => item.getBoundingClientRect().right - edge));
      });
      expect(overflow, `${width} px`).toBeLessThanOrEqual(0.5);
    }
  });
});

test.describe('3.2 C-03: faixa da meta batida', () => {
  test('aparece uma vez no dia, some em 4 s e não toma o foco', async ({ page }) => {
    await seedHistory(goalHistory({ streak: 12, today: 20 }));
    await page.clock.install();
    // O login já abre a Hoje: é essa a primeira vez do dia. Um `goto` a mais recarregaria a tela com o dia marcado.
    await login(page);
    await expect(goalBand(page)).toContainText('20 min · ofensiva: 13 dias');
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
    await page.clock.runFor(4_500);
    await expect(goalBand(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText('Meta do dia batida')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(goalBand(page)).toHaveCount(0);
  });
});
