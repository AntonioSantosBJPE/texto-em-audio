import type { Page } from '@playwright/test';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { mainButton, prepare, savedCount, waitAudio } from './support/marking';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const DELAY_MS = 2000;

// Segura cada resposta do servidor (server functions) por 2 s: a tela abre com a resposta ainda a caminho.
async function slowServer(page: Page) {
  const state = { pending: 0 };
  await page.route(
    (url) => url.pathname.startsWith('/_serverFn/'),
    async (route) => {
      state.pending += 1;
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      await route.continue().catch(() => undefined);
      state.pending -= 1;
    },
  );
  // Espera as respostas que ainda estavam a caminho chegarem: é aí que uma tela mal feita remontaria.
  return () => expect.poll(() => state.pending, { timeout: 10_000 }).toBe(0);
}

const THREE: [number, number][] = [
  [0, 1200],
  [1200, 3600],
];

// Marca o botão principal da tela para saber depois se ela foi remontada (um nó novo seria outra identidade).
const tagMain = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __main: Element | null }).__main = document.getElementById('mark-main');
  });
const sameMain = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __main: Element | null }).__main === document.getElementById('mark-main'),
  );

test.describe('abertura com o servidor lento (lição 1.2c)', () => {
  test('pela lista: a tela só aparece com a resposta e as marcas feitas depois ficam', async ({ page }) => {
    await prepare(page, 'Lenta lista', THREE);
    await page.goto('/textos');
    const lateResponses = await slowServer(page);
    await page.getByRole('button', { name: 'Ações do texto Lenta lista' }).click();
    const started = Date.now();
    await page.getByRole('menuitem', { name: 'Áudio e marcação' }).click();
    await expect(page.getByRole('button', { name: 'Continuar da frase 3' })).toBeVisible();
    // O roteador só mostra a tela do texto com a resposta: não há tela de formulário pela metade para a pessoa mexer.
    expect(Date.now() - started, 'a tela esperou a resposta').toBeGreaterThanOrEqual(DELAY_MS - 300);
    await page.getByRole('button', { name: 'Continuar da frase 3' }).click();
    await expect(page).toHaveURL(/modo=marcar/);
    await expect(mainButton(page)).toBeVisible({ timeout: 15_000 });
    await tagMain(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 5.8);
    await page.keyboard.press('Space');
    await savedCount(page, 3);
    await page.getByRole('button', { name: 'Pausar' }).click();
    await lateResponses();
    await expect(page).toHaveURL(/modo=marcar/);
    await savedCount(page, 3);
    expect(await sameMain(page), 'a tela não foi remontada').toBe(true);
    await expect(page.getByRole('status').filter({ hasText: 'Mudanças não salvas' })).toBeVisible();
  });

  test('direto em ?passo=3&modo=marcar: a marcação abre depois da resposta, sem voltar ao passo 3 nem remontar', async ({
    page,
  }) => {
    const id = await prepare(page, 'Lenta direta', THREE);
    const lateResponses = await slowServer(page);
    await page.goto(`/textos/${id}/editar?passo=3&modo=marcar`);
    await expect(mainButton(page)).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/modo=marcar/);
    await tagMain(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 5.8);
    await page.keyboard.press('Space');
    await savedCount(page, 3);
    await page.getByRole('button', { name: 'Pausar' }).click();
    await lateResponses();
    await expect(page).toHaveURL(/modo=marcar/);
    await savedCount(page, 3);
    expect(await sameMain(page), 'a tela não foi remontada').toBe(true);
  });
});
