import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { expect, test } from './support/fixtures';
import {
  blocksLoaded,
  expectStudyTime,
  longDay,
  numbers,
  openProgress,
  progressTitle,
  resetHistory,
  seedBlocksHistory,
  seedStandardHistory,
  tagChip,
} from './support/progress';

test.setTimeout(60_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const timeChart = (page: Page) => page.getByRole('group', { name: /^Tempo de estudo\./ });
const heatMap = (page: Page) => page.getByRole('group', { name: /^Dias estudados\./ });
// O que o teclado anuncia ao leitor de tela.
const announced = (page: Page, text: string) =>
  expect(page.getByRole('status').filter({ hasText: text })).toHaveText(text);

// Axe e rolagem lateral nas três larguras, claro e escuro.
async function checkScreen(page: Page, label: string) {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [320, 390, 1280]) {
      const where = `${label} (${theme}, ${width})`;
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, medido combinação por combinação
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      await animationsSettled(page);
      expect(await axeViolations(page), where).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${where}: rolagem horizontal`).toBeLessThanOrEqual(0);
    }
  }
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

test.describe('C-08: larguras, temas e leitura sem mouse', () => {
  test('axe e sem rolagem lateral em 320, 390 e 1280, claro e escuro, no Geral e com tag', async ({ page }) => {
    await seedBlocksHistory();
    await openProgress(page);
    await blocksLoaded(page);
    await checkScreen(page, 'Geral');
    await tagChip(page, '#curso').click();
    await expect(page.getByRole('region', { name: 'Tag curso' })).toContainText('1/2 textos concluídos');
    await blocksLoaded(page);
    await checkScreen(page, 'com tag');
  });

  test('conta sem estudo: o convite para os Textos, sem gráfico solto', async ({ page }) => {
    await login(page);
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Progresso' }).click();
    await expect(page.getByText('Seu progresso aparece aqui depois do primeiro estudo.')).toBeVisible();
    await expect(numbers(page)).toHaveCount(0);
    await expect(timeChart(page)).toHaveCount(0);
    await checkScreen(page, 'conta nova');
    await page.getByRole('link', { name: 'Ir para Textos' }).click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
  });

  test('as setas andam pelos dias do gráfico e do mapa, e a tabela diz o mesmo', async ({ page }) => {
    const { day } = await seedStandardHistory();
    await openProgress(page);

    await timeChart(page).focus();
    // A primeira seta abre o dia mais novo.
    await page.keyboard.press('ArrowLeft');
    await announced(page, `${longDay(day(0))}: 10min · meta 20min`);
    await page.keyboard.press('ArrowLeft');
    await announced(page, `${longDay(day(1))}: sem estudo · meta 20min`);
    // O primeiro dia do período é de antes da mudança: vale a meta de então.
    await page.keyboard.press('Home');
    await announced(page, `${longDay(day(29))}: sem estudo · meta 15min`);
    await page.keyboard.press('End');
    await announced(page, `${longDay(day(0))}: 10min · meta 20min`);
    await expect(
      page.getByRole('table', { name: 'Tempo de estudo' }).getByRole('row', { name: longDay(day(3)) }),
    ).toContainText('25min · meta batida');

    await heatMap(page).focus();
    await page.keyboard.press('ArrowUp');
    await announced(page, `${longDay(day(0))}: 10min · meta 20min`);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await announced(page, `${longDay(day(3))}: 25min · meta batida`);
    // De lado anda uma semana.
    await page.keyboard.press('ArrowLeft');
    await announced(page, `${longDay(day(10))}: sem estudo`);
    await expect(
      page.getByRole('table', { name: 'Dias estudados' }).getByRole('row', { name: longDay(day(20)) }),
    ).toContainText('30min · meta batida');
  });

  test('os números ao lado do mapa batem com as metas de cada dia', async ({ page }) => {
    await seedStandardHistory();
    await openProgress(page);
    const stats = page.getByRole('list', { name: 'Resumo dos dias' }).getByRole('listitem');
    await expect(stats).toHaveText([
      /^4\s*dias com estudo$/,
      /^3\s*dias com meta$/,
      /^0\s*ofensiva atual$/,
      /^1\s*maior ofensiva$/,
    ]);
  });
});

test.describe('C-08 e D1: no celular, com toque', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('abre pelo topo da Hoje, fora da barra de baixo, e volta para ela', async ({ page }) => {
    await seedStandardHistory();
    await login(page);
    const bar = page.getByRole('navigation', { name: 'Barra inferior' });
    await expect(bar.getByRole('link')).toHaveCount(5);
    await expect(bar.getByRole('link', { name: 'Progresso' })).toHaveCount(0);
    await page.getByRole('main').getByRole('link', { name: 'Progresso' }).tap();
    await expect(progressTitle(page)).toBeVisible();
    await expectStudyTime(page, '1h05');
    await page.getByRole('main').getByRole('link', { name: 'Hoje' }).tap();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
  });

  test('tocar numa barra e num dia do mapa mostra o valor; tocar fora fecha', async ({ page }) => {
    const { day } = await seedStandardHistory();
    await login(page);
    await page.getByRole('main').getByRole('link', { name: 'Progresso' }).tap();
    const tip = page.locator('[data-chart-tip]');

    await timeChart(page).locator('[data-index]').last().tap();
    await expect(tip).toHaveText(`${longDay(day(0))}10min · meta 20min`);
    await progressTitle(page).tap();
    await expect(tip).toHaveCount(0);

    await heatMap(page).locator('[data-index]').last().tap();
    await expect(tip).toHaveText(`${longDay(day(0))}10min · meta 20min`);
    await progressTitle(page).tap();
    await expect(tip).toHaveCount(0);
  });
});
