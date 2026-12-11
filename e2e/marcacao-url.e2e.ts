import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioSeconds, enterMarking, mainButton, prepare, waitAudio } from './support/marking';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const PLAYER_KEY = 'tea.player.v1';
const stored = (page: import('@playwright/test').Page) => page.evaluate((key) => localStorage.getItem(key), PLAYER_KEY);

test.describe('o modo na URL', () => {
  test('entrar empilha uma entrada e o Voltar do navegador sai do modo, sem perder as marcas', async ({ page }) => {
    const id = await prepare(page, 'Voltar');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space');
    await expect(page.getByText('1/4 frases marcadas').locator('visible=true')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/editar\\?passo=3$`));
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toHaveCount(0);
    await expect(page.getByText('1/4 frases marcadas').locator('visible=true')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Mudanças não salvas' })).toBeVisible();
  });

  test('"Voltar ao passo 3" não deixa entrada duplicada: o Voltar seguinte sai do texto', async ({ page }) => {
    const id = await prepare(page, 'Sem duplicata');
    await page.goto('/textos');
    await page.goto(`/textos/${id}/editar?passo=3`);
    await enterMarking(page);
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await expect(page).toHaveURL(/passo=3$/);
    await expect(mainButton(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/textos$/);
  });

  test('recarregar dentro do modo abre pausado e o Voltar do navegador não o repete', async ({ page }) => {
    const id = await prepare(page, 'Recarrega');
    await page.goto(`/textos/${id}/editar?passo=3&modo=marcar`);
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    await expect(mainButton(page)).toContainText('Começar');
    expect(await page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await expect(page).toHaveURL(/passo=3$/);
    await page.goBack();
    await expect(page).not.toHaveURL(/modo=marcar/);
  });

  test('sem áudio ou com tudo marcado, a URL abre o passo 3', async ({ page }) => {
    const id = await prepare(page, 'Tudo', [
      [0, 1200],
      [1200, 3600],
      [3600, 5700],
      [5700, 8300],
    ]);
    await page.goto(`/textos/${id}/editar?passo=3&modo=marcar`);
    await expect(page).toHaveURL(/passo=3$/);
    await expect(page.getByRole('button', { name: 'Recomeçar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toHaveCount(0);
    // Sem áudio: um texto só com frases.
    const bare = await createText(page, 'Sem áudio', { body: 'Um. Dois.' });
    await page.goto(`/textos/${bare}/editar?passo=3&modo=marcar`);
    await expect(page).toHaveURL(/passo=3$/);
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toHaveCount(0);
  });
});

test.describe('C-10: nada é gravado no aparelho enquanto se marca', () => {
  test('nem ao marcar, ouvir um trecho ou recarregar; ao sair, o áudio fica pausado no começo e só então é guardado', async ({
    page,
  }) => {
    const id = await prepare(page, 'Aparelho');
    // O que o aparelho tinha antes (ouvir pelo cartão deixa um ponto guardado).
    await page.getByRole('group', { name: 'Áudio da variante' }).getByRole('button', { name: 'Tocar' }).click();
    await waitAudio(page, 0.5);
    await page.getByRole('group', { name: 'Áudio da variante' }).getByRole('button', { name: 'Pausar' }).click();
    await expect.poll(() => stored(page)).not.toBeNull();
    const before = await stored(page);

    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space');
    // Ouvir um trecho também não mexe no ponto guardado.
    await page.getByRole('button', { name: /Um\./ }).click();
    await page.getByRole('button', { name: 'Ouvir trecho' }).click();
    // O trecho toca e para sozinho: só então o aparelho é conferido.
    const clipState = (paused: boolean) =>
      page.waitForFunction(
        (want) => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused === want,
        paused,
        { polling: 'raf' },
      );
    await clipState(false);
    await clipState(true);
    expect(await stored(page)).toBe(before);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    expect(await stored(page), 'nem recarregando dentro do modo').toBe(before);

    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/editar\\?passo=3$`));
    await expect.poll(() => stored(page)).not.toBe(before);
    const after = JSON.parse((await stored(page)) ?? 'null');
    expect(JSON.stringify(after)).toContain('"positionMs":0');
    expect(await audioSeconds(page)).toBe(0);
  });
});

test.describe('C-19: o mini-player some marcando e volta ao sair', () => {
  test('desktop: some enquanto marca; ao sair o áudio está pausado no começo e o mini-player volta fora do cartão', async ({
    page,
  }) => {
    const id = await prepare(page, 'Mini');
    await page.getByRole('group', { name: 'Áudio da variante' }).getByRole('button', { name: 'Tocar' }).click();
    await waitAudio(page, 0.5);
    await page.goto('/textos');
    await expect(page.getByRole('region', { name: 'Player' }).first()).toBeVisible();
    await page
      .getByRole('link', { name: /Mini/ })
      .first()
      .click()
      .catch(() => undefined);
    await page.goto(`/textos/${id}/editar?passo=3`);
    await enterMarking(page);
    await expect(page.getByRole('region', { name: 'Player' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
    await expect(page).toHaveURL(/passo=3$/);
    await page.goto('/textos');
    const mini = page.getByRole('region', { name: 'Player' });
    await expect(mini.first()).toBeVisible();
    await expect(mini.first().getByRole('button', { name: 'Tocar' })).toBeVisible();
  });
});
