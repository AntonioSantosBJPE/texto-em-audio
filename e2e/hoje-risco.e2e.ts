import { expect, test } from './support/fixtures';
import { resetHistory } from './support/progress';
import { goalHistory, openTodayAt, riskNotice } from './support/today-goal';

test.setTimeout(30_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

test.describe('3.2 C-04: ofensiva em risco', () => {
  test('aparece quando dá 20h com a tela aberta, sem releitura', async ({ page, context, consoleGuard }) => {
    // Conforme a hora do dia real, o relógio simulado cai perto do vencimento do endereço do áudio e o app tenta renová-lo.
    consoleGuard.allow(/ERR_INTERNET_DISCONNECTED/);
    await openTodayAt(page, goalHistory({ streak: 2, today: 12 }), '19:59');
    await expect(riskNotice(page)).toHaveCount(0);
    // Sem rede nenhuma: o que aparecer vem só do relógio do aparelho.
    await context.setOffline(true);
    await page.clock.runFor(70_000);
    await expect(riskNotice(page)).toContainText('Faltam 8 minutos para manter a sequência.');
    await expect(riskNotice(page).getByRole('button', { name: 'Ouvir 8 min' })).toBeVisible();
  });

  test('"Hoje não" esconde até o dia seguinte, também depois de recarregar', async ({ page }) => {
    await openTodayAt(page, goalHistory({ streak: 2, today: 12 }), '20:00');
    await riskNotice(page).getByRole('button', { name: 'Hoje não' }).click();
    await expect(riskNotice(page)).toHaveCount(0);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(riskNotice(page)).toHaveCount(0);
  });

  test('sem concluídos, o botão é o do texto em destaque', async ({ page }) => {
    await openTodayAt(page, goalHistory({ streak: 2, concluded: false }), '21:40');
    await expect(riskNotice(page).getByRole('link', { name: 'Praticar' })).toBeVisible();
    await expect(riskNotice(page).getByRole('button', { name: /^Ouvir/ })).toHaveCount(0);
  });

  for (const [name, history] of [
    ['ofensiva de 1 dia', goalHistory({ streak: 1, today: 12 })],
    ['meta já batida', goalHistory({ streak: 2, today: 20 })],
  ] as const) {
    test(`sem aviso com ${name}`, async ({ page }) => {
      await openTodayAt(page, history, '21:40');
      await expect(riskNotice(page)).toHaveCount(0);
    });
  }
});
