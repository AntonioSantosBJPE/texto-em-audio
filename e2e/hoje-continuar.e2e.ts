import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { addStudySessionToday, resetSettings, resetTexts, setDailyGoal } from './support/db';
import { expect, test } from './support/fixtures';
import { HEADING_PATTERN, makeTodayTexts } from './support/today';

test.setTimeout(30_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const section = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByText(name, { exact: true }) });
const others = (page: Page) => section(page, 'Outros em andamento').getByRole('listitem');

// A conta tem de um a nove textos conforme o teste; o mais recente por escuta é o destaque.
async function studied(page: Page) {
  await login(page);
  await makeTodayTexts(page, [
    { title: 'Hoje Alfa', phase: 'practicing', listens: 3, minutesAgo: 2 },
    { title: 'Hoje Beta', phase: 'unraveling', listens: 2, minutesAgo: 20 },
    { title: 'Hoje Gama', phase: 'mastering', listens: 4, minutesAgo: 30 },
    { title: 'Hoje Delta', phase: 'practicing', listens: 1, minutesAgo: 40 },
    { title: 'Hoje Epsilon', phase: 'unraveling', listens: 1, minutesAgo: 50 },
    { title: 'Hoje Zeta', phase: 'practicing', listens: 1, minutesAgo: 60 },
    { title: 'Hoje Concluído', phase: 'done', listens: 5, minutesAgo: 1 },
    { title: 'Hoje Arquivado', phase: 'practicing', listens: 5, minutesAgo: 1, archived: true },
    { title: 'Hoje Sem Estudo', phase: 'new' },
  ]);
}

test.describe('C-01, C-02, C-04: minutos, Continuar e Outros em andamento', () => {
  test('a data, os minutos da meta, o destaque e no máximo quatro outros, na ordem de "estudados recentemente"', async ({
    page,
  }) => {
    await studied(page);
    // A sessão fica no texto concluído: não disputa o destaque, e conta nos minutos (todos os modos). A de ontem não entra.
    await addStudySessionToday('Hoje Concluído', 14 * 60 + 55, 'practice');
    await addStudySessionToday('Hoje Concluído', 600, 'unravel', 1);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await expect(page.locator('main p').filter({ hasText: HEADING_PATTERN }).first()).toBeVisible();
    await expect(page.locator('main p').filter({ hasText: /^14\s*\/ 20 min$/ })).toBeVisible();
    await expect(page.getByText('faltam 6 min')).toBeVisible();
    const bar = page.getByRole('progressbar', { name: 'Meta do dia' });
    await expect(bar).toHaveAttribute('value', '14');
    await expect(bar).toHaveAttribute('max', '20');

    const focus = section(page, 'Continuar');
    await expect(focus.getByRole('heading', { name: 'Hoje Alfa' })).toBeVisible();
    await expect(focus).toContainText('Praticando · 3 escutas');
    await expect(focus).toContainText('2 frases');
    await expect(focus.getByRole('link', { name: 'Praticar' })).toBeVisible();

    await expect(others(page).getByRole('heading', { level: 3 })).toHaveText([
      'Hoje Beta',
      'Hoje Gama',
      'Hoje Delta',
      'Hoje Epsilon',
    ]);
    await expect(others(page).nth(0)).toContainText('Desvendando');
    await expect(others(page).nth(0)).toContainText('2 escutas');
    await expect(others(page).nth(1)).toContainText('Dominando');
    await expect(page.getByText('Hoje Zeta')).toHaveCount(0);
    await expect(page.getByText('Hoje Arquivado')).toHaveCount(0);
    // Sem estudo, aparece só na seção "Começar" (spec 4.1, D4).
    await expect(section(page, 'Começar').getByRole('heading', { level: 3 })).toHaveText(['Hoje Sem Estudo']);
  });

  test('o botão do destaque abre o modo da fase; a linha abre o Detalhe e o círculo o modo', async ({ page }) => {
    await studied(page);
    await page.goto('/');
    await section(page, 'Continuar').getByRole('link', { name: 'Praticar' }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}\/praticar/);

    await page.goto('/');
    await others(page).filter({ hasText: 'Hoje Gama' }).getByRole('link', { name: 'Hoje Gama', exact: true }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Hoje Gama', level: 1 })).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: 'Desvendar Hoje Beta' }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}\/desvendar/);
  });

  test('a meta vem de Ajustes e batida mostra a marca com a barra cheia', async ({ page }) => {
    await login(page);
    await makeTodayTexts(page, [{ title: 'Hoje Meta', phase: 'practicing', listens: 1 }]);
    await setDailyGoal(10);
    await addStudySessionToday('Hoje Meta', 15 * 60);
    await page.goto('/');
    await expect(page.getByText('/ 10 min')).toBeVisible();
    await expect(page.getByText('Meta do dia batida')).toBeVisible();
    await expect(page.getByText(/faltam/)).toHaveCount(0);
    const bar = page.getByRole('progressbar', { name: 'Meta do dia' });
    await expect(bar).toHaveAttribute('value', '10');
    await expect(bar).toHaveAttribute('max', '10');
  });
});

test.describe('C-03: sem estudo e sem textos', () => {
  test('textos sem estudo: "Começar" com o mais recente em Desvendar, sem outros', async ({ page }) => {
    await login(page);
    await makeTodayTexts(page, [{ title: 'Hoje Velho' }, { title: 'Hoje Novo' }]);
    await page.goto('/');
    const focus = section(page, 'Começar');
    await expect(focus.getByRole('heading', { name: 'Hoje Novo' })).toBeVisible();
    await expect(focus).toContainText('Novo · 0 escutas');
    await expect(focus.getByRole('link', { name: 'Desvendar' })).toBeVisible();
    await expect(page.getByText('Outros em andamento')).toHaveCount(0);
    await expect(page.getByText('faltam 20 min')).toBeVisible();
  });

  test('sem nenhum texto: o convite com Novo texto e a meta visível', async ({ page }) => {
    await login(page);
    await page.goto('/');
    await expect(page.getByText('Cadastre seu primeiro texto')).toBeVisible();
    await expect(page.getByText('/ 20 min')).toBeVisible();
    await page.getByRole('link', { name: 'Novo texto' }).click();
    await expect(page).toHaveURL(/\/textos\/novo$/);
  });

  test('só concluídos e arquivados: sem destaque nem outros, a meta fica', async ({ page }) => {
    await login(page);
    await makeTodayTexts(page, [
      { title: 'Hoje Feito', phase: 'done', listens: 2 },
      { title: 'Hoje Guardado', phase: 'practicing', listens: 2, archived: true },
    ]);
    await page.goto('/');
    await expect(page.getByText('/ 20 min')).toBeVisible();
    await expect(page.getByText('Continuar', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Começar', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Outros em andamento')).toHaveCount(0);
  });
});
