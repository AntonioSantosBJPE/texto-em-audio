import { login } from './support/auth';
import { expect, test } from './support/fixtures';
import { resetHistory, seedHistory } from './support/progress';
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
