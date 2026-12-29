import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { hardRow, hardSentences, train } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { pathOf, search } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|dynamically imported module|\/_serverFn\//;

// Aberta direto, a lista vem do servidor: o navegador não roda o loader, e o código dele tem de vir com a tela.
for (const way of ['aberta direto', 'recarregada'] as const) {
  test(`sem rede, a lista ${way} volta do texto com o filtro (C-06, C-08)`, async ({ page, context, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    await login(page);
    await hardSentences(page);
    await page.goto('/cards/dificeis?tag=viagem');
    if (way === 'recarregada') await page.reload();
    await expect(train(page, 2)).toBeVisible();
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    // A frase 3 não é a primeira da lista.
    await hardRow(page, 'Frase 3.').getByRole('button', { name: 'Abrir no texto' }).click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await page.getByRole('button', { name: 'Voltar às frases difíceis' }).click();

    await expect(train(page, 2)).toBeVisible();
    expect(pathOf(page)).toBe('/cards/dificeis');
    expect(search(page)).toEqual({ tag: 'viagem' });
    await expect(hardRow(page, 'Frase 2.')).toContainText('Dias com erro: Escuta 3 · Leitura 1');
    await expect(hardRow(page, 'Frase 3.').getByRole('button', { name: 'Abrir no texto' })).toBeFocused();
    await expect(page.getByText('Não foi possível carregar as frases difíceis.')).toHaveCount(0);
    await checkAxeAndScroll(page, `lista ${way} depois da volta sem rede`);
  });
}
