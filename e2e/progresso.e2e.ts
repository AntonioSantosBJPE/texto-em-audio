import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import {
  expectStudyTime,
  groupingButton,
  numbers,
  openProgress,
  periodButton,
  progressTitle,
  resetHistory,
  seedStandardHistory,
  tagChip,
  tile,
} from './support/progress';

test.setTimeout(30_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const chartRows = (page: Page) => page.getByRole('table', { name: 'Tempo de estudo' }).getByRole('row');
const expectListens = (page: Page, value: string) =>
  expect(tile(page, 'Escutas').getByText(value, { exact: true })).toBeVisible();

test.describe('C-03: período, tag e agrupamento na URL', () => {
  test('cada período muda os números e a URL; o padrão fica fora dela', async ({ page }) => {
    await seedStandardHistory();
    await openProgress(page);
    await expect(periodButton(page, '30d')).toHaveAttribute('aria-pressed', 'true');
    await expectStudyTime(page, '1h05');
    await expectListens(page, '3');
    // Uma linha por dia do período, mais o cabeçalho.
    await expect(chartRows(page)).toHaveCount(31);
    expect(params(page)).toEqual({});

    await periodButton(page, '7d').click();
    await expectStudyTime(page, '35min');
    await expectListens(page, '2');
    await expect(chartRows(page)).toHaveCount(8);
    await expect.poll(() => params(page)).toEqual({ periodo: '7d' });

    await periodButton(page, 'Tudo').click();
    await expectStudyTime(page, '2h35');
    await expectListens(page, '6');
    // Tudo agrupa sozinho: diz como, sem a escolha.
    await expect(page.getByRole('region', { name: 'Tempo de estudo' }).getByText('por semana')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Agrupar por' })).toHaveCount(0);
    await expect.poll(() => params(page)).toEqual({ periodo: 'tudo' });

    await periodButton(page, '30d').click();
    await expectStudyTime(page, '1h05');
    await expect.poll(() => params(page)).toEqual({});
  });

  test('período, tag e agrupamento sobrevivem a recarregar, sair, voltar e avançar', async ({ page }) => {
    await seedStandardHistory();
    await openProgress(page);
    await periodButton(page, '90d').click();
    await expect(groupingButton(page, 'semana')).toHaveAttribute('aria-pressed', 'true');
    await groupingButton(page, 'dia').click();
    await tagChip(page, '#curso').click();

    const filtered = async () => {
      await expect(progressTitle(page)).toBeVisible();
      await expect(periodButton(page, '90d')).toHaveAttribute('aria-pressed', 'true');
      await expect(groupingButton(page, 'dia')).toHaveAttribute('aria-pressed', 'true');
      await expect(tagChip(page, '#curso')).toHaveAttribute('aria-pressed', 'true');
      await expectStudyTime(page, '1h15');
      await expect(chartRows(page)).toHaveCount(91);
      await expect(page.getByRole('region', { name: 'Tag curso' })).toContainText('1/2 textos concluídos');
      await expect.poll(() => params(page)).toEqual({ periodo: '90d', por: 'dia', tag: 'curso' });
    };
    await filtered();

    await page.reload();
    await filtered();

    const sidebar = page.getByRole('navigation', { name: 'Menu lateral' });
    await sidebar.getByRole('link', { name: 'Textos' }).click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    await page.goBack();
    await filtered();

    // Trocar filtro não empilha histórico: o voltar sai da tela, não desfaz o filtro.
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await page.goForward();
    await filtered();
  });

  test('valor inválido cai no padrão e a tag que não existe volta ao Geral', async ({ page }) => {
    await seedStandardHistory();
    await openProgress(page);
    await page.goto('/progresso?periodo=1ano&por=mes&tag=nao-existe');
    await expect(numbers(page)).toBeVisible();
    await expect(periodButton(page, '30d')).toHaveAttribute('aria-pressed', 'true');
    await expect(groupingButton(page, 'dia')).toHaveAttribute('aria-pressed', 'true');
    await expect(tagChip(page, 'Geral')).toHaveAttribute('aria-pressed', 'true');
    await expectStudyTime(page, '1h05');
    await expect.poll(() => params(page).tag).toBeUndefined();
  });
});
