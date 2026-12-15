import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countPhaseChanges, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, makeText } from './support/study';
import { readPhase } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const actions = (page: Page, title: string) => page.getByRole('button', { name: `Ações do texto ${title}` });

test.describe('C-04: "Começar a desvendar" grava a fase', () => {
  test('o clique grava, abre o Desvendar, o Detalhe mostra o histórico e o "Apagar" fica desligado', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Começar grava', { sentences: 3 });
    await page.goto(detailUrl(id));
    await expect(page.getByRole('region', { name: 'Histórico' })).not.toContainText('Desvendar iniciado');

    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/desvendar`));
    expect(await readPhase('Começar grava')).toBe('unraveling');
    expect(await countPhaseChanges('Começar grava')).toBe(1);

    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page.getByRole('region', { name: 'Fase do texto' })).toContainText('Desvendando');
    await expect(page.getByRole('region', { name: 'Histórico' })).toContainText('Desvendar iniciado');
    await expect(page.getByRole('link', { name: 'Continuar desvendando' })).toBeVisible();
    expect(await countPhaseChanges('Começar grava')).toBe(1);

    await page.goto('/textos');
    await actions(page, 'Começar grava').click();
    await expect(page.getByRole('menuitem', { name: 'Apagar' })).toHaveAttribute('aria-disabled', 'true');
  });
});
