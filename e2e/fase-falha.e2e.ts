import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled } from './support/axe';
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

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch|net::ERR/;
const card = (page: Page) => page.getByRole('region', { name: 'Fase do texto' });

test.describe('C-07: rede fora e duas abas na mudança de fase', () => {
  test('"Começar a desvendar" sem rede avisa no rodapé e, com a rede de volta, "Tentar de novo" grava uma vez', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Começar sem rede', { sentences: 2 });
    await page.goto(detailUrl(id));

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    const warning = page.getByRole('status').filter({ hasText: 'Não foi possível mudar a fase. Confira a conexão.' });
    await expect(warning).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}(\\?.*)?$`));
    expect(await countPhaseChanges('Começar sem rede')).toBe(0);

    await context.setOffline(false);
    await warning.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/desvendar`));
    expect(await readPhase('Começar sem rede')).toBe('unraveling');
    expect(await countPhaseChanges('Começar sem rede')).toBe(1);
  });

  test('painel sem rede mostra o alerta com "Tentar de novo" e depois grava uma só mudança', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Painel sem rede', { sentences: 2 });
    await patchText('Painel sem rede', { phase: 'unraveling' });
    await page.goto(detailUrl(id));

    await card(page).getByRole('button', { name: 'Mudar de fase' }).click();
    const panel = page.getByRole('dialog', { name: 'Mudar de fase' });
    // O rádio é `sr-only` (1 px): no meio do zoom de entrada ele encolhe e o Playwright o dá como fora da tela.
    await animationsSettled(page);
    await panel.getByRole('radio', { name: /95%/ }).check({ force: true });
    await context.setOffline(true);
    await panel.getByRole('button', { name: /^Mudar para/ }).click();
    await expect(panel.getByRole('alert')).toContainText('Não foi possível mudar a fase. Confira a conexão.');
    expect(await countPhaseChanges('Painel sem rede')).toBe(0);

    await context.setOffline(false);
    await panel.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(panel).toHaveCount(0);
    expect(await countPhaseChanges('Painel sem rede')).toBe(1);
  });

  test('duas abas: a primeira muda, a segunda recebe o aviso e passa a mostrar a fase atual', async ({
    page,
    context,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Duas abas fase', { sentences: 2 });
    const other = await context.newPage();
    await other.goto(detailUrl(id));
    await page.goto(detailUrl(id));
    await expect(card(other)).toContainText('Novo');

    await page.getByRole('button', { name: 'Começar a desvendar' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/desvendar`));
    expect(await countPhaseChanges('Duas abas fase')).toBe(1);

    await other.getByRole('button', { name: 'Começar a desvendar' }).click();
    await expect(other.getByRole('status').filter({ hasText: 'A fase mudou em outra aba.' })).toBeVisible();
    await expect(card(other)).toContainText('Desvendando');
    await expect(other.getByRole('link', { name: 'Continuar desvendando' })).toBeVisible();
    expect(await countPhaseChanges('Duas abas fase')).toBe(1);
    expect(await readPhase('Duas abas fase')).toBe('unraveling');
  });
});
