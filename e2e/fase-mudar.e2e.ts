import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { countPhaseChanges, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, makeText, patchText } from './support/study';
import { readPhase } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const card = (page: Page) => page.getByRole('region', { name: 'Fase do texto' });
const history = (page: Page) => page.getByRole('region', { name: 'Histórico' });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Mudar de fase' });
const TIMINGS: ([number, number] | null)[] = [
  [0, 1200],
  [1800, 3600],
];

for (const [label, size] of [
  ['celular 390', { width: 390, height: 844 }],
  ['computador 1280', { width: 1280, height: 800 }],
] as const) {
  test.describe(`C-05: mudar de fase pelo painel (${label})`, () => {
    test('avançar com a próxima já marcada, escolher o entendimento, gravar e ver no histórico', async ({ page }) => {
      await page.setViewportSize(size);
      await login(page);
      const title = `Mudar ${label}`;
      const { id } = await makeText(page, title, { sentences: 2, audio: true, timings: TIMINGS });
      await patchText(title, { phase: 'unraveling' });
      await page.goto(detailUrl(id));

      await card(page).getByRole('button', { name: 'Mudar de fase' }).click();
      await expect(panel(page)).toBeVisible();
      await expect(panel(page).getByRole('button', { name: 'Praticar', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const submit = panel(page).getByRole('button', { name: 'Mudar para Praticar' });
      await expect(submit).toHaveAttribute('aria-disabled', 'true');
      await expect(panel(page).getByText('Escolha quanto você entende.')).toBeVisible();
      await submit.click({ force: true });
      expect(await countPhaseChanges(title)).toBe(0);
      expect(await axeViolations(page, { popupOpen: true })).toEqual([]);

      // O rádio é `sr-only` (1 px): no meio do zoom de entrada ele encolhe e o Playwright o dá como fora da tela.
      await animationsSettled(page);
      await panel(page).getByRole('radio', { name: /80%/ }).check({ force: true });
      await submit.click();
      await expect(panel(page)).toHaveCount(0);
      await expect.poll(() => readPhase(title)).toBe('practicing');
      expect(await countPhaseChanges(title)).toBe(1);
      await expect(card(page)).toContainText('Praticando');
      await expect(history(page)).toContainText('Praticar · entendimento 80%');
      await expect(card(page).getByRole('button', { name: 'Mudar de fase' })).toBeFocused();
    });

    test('voltar de fase e de Concluído grava e o Cancelar não grava nada', async ({ page }) => {
      await page.setViewportSize(size);
      await login(page);
      const title = `Voltar ${label}`;
      const { id } = await makeText(page, title, { sentences: 2, audio: true, timings: TIMINGS });
      await patchText(title, { phase: 'done' });
      await page.goto(detailUrl(id));

      await card(page).getByRole('button', { name: 'Mudar de fase' }).click();
      await panel(page).getByRole('button', { name: 'Cancelar' }).click();
      await expect(panel(page)).toHaveCount(0);
      expect(await countPhaseChanges(title)).toBe(0);

      await card(page).getByRole('button', { name: 'Mudar de fase' }).click();
      await panel(page).getByRole('button', { name: 'Praticar', exact: true }).click();
      // O rádio é `sr-only` (1 px): no meio do zoom de entrada ele encolhe e o Playwright o dá como fora da tela.
      await animationsSettled(page);
      await panel(page).getByRole('radio', { name: /60%/ }).check({ force: true });
      await panel(page).getByRole('button', { name: 'Voltar para Praticar' }).click();
      await expect(panel(page)).toHaveCount(0);
      await expect.poll(() => readPhase(title)).toBe('practicing');
      await expect(history(page)).toContainText('Voltou para Praticar · entendimento 60%');
    });
  });
}
