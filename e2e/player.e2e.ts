import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

const SEED = join(import.meta.dirname, '..', 'seed', 'audio');
const fixture = (file: string, name: string, mimeType: string) => ({
  name,
  mimeType,
  buffer: readFileSync(join(SEED, file)),
});
// Nomes próprios: os "exemplo-%" do seed são conferidos por outro teste.
const MP3 = fixture('exemplo-1.mp3', 'player-1.mp3', 'audio/mpeg');
const M4A = fixture('exemplo-1.m4a', 'player-1.m4a', 'audio/mp4');

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const card = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });
const wave = (page: Page) => card(page).getByRole('slider', { name: 'Posição do áudio' });

// Cria o texto, abre o passo 3 e envia o arquivo; devolve o ID do texto.
async function textWithAudio(page: Page, title: string, file: typeof MP3 = MP3) {
  await login(page);
  const id = await createText(page, title);
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(file);
  await expect(card(page)).toContainText(file.name);
  await expect(wave(page)).toBeVisible();
  return id;
}

// O tempo que a onda diz, como segundos inteiros ("0:06 de 0:08" → 6).
async function seconds(page: Page): Promise<number> {
  const text = (await wave(page).getAttribute('aria-valuetext')) ?? '';
  const match = /^(\d+):(\d\d) de /.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
}

for (const [label, file] of [
  ['MP3', MP3],
  ['M4A', M4A],
] as const) {
  test(`C-10: enviar, tocar, ver o tempo andar, clicar na onda e ±5 s (${label}, com a CSP do build)`, async ({
    page,
  }) => {
    await textWithAudio(page, `Tocar ${label}`, file);
    await expect(wave(page)).toHaveAttribute('aria-valuetext', /^0:00 de 0:0[78]$/);
    await expect(wave(page)).toBeDisabled();

    // Clique de verdade: o Chromium só deixa tocar depois de um gesto.
    await card(page).getByRole('button', { name: 'Tocar' }).click();
    await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect.poll(() => seconds(page), { message: 'o tempo anda' }).toBeGreaterThanOrEqual(1);

    await card(page).getByRole('button', { name: 'Pausar' }).click();
    await expect(card(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    const paused = await seconds(page);
    await page.waitForTimeout(1200);
    expect(await seconds(page), 'pausado, o tempo não anda').toBe(paused);

    // Clique na onda: a 75% de 8 s.
    const box = await wave(page).boundingBox();
    if (box === null) throw new Error('onda sem caixa');
    await wave(page).click({ position: { x: box.width * 0.75, y: box.height / 2 } });
    await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(5);
    expect(await seconds(page)).toBeLessThanOrEqual(7);

    await card(page)
      .getByRole('button', { name: /voltar 5 segundos/ })
      .click();
    await expect.poll(() => seconds(page)).toBeLessThanOrEqual(2);
    await card(page)
      .getByRole('button', { name: /avançar 5 segundos/ })
      .click();
    await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(5);
  });
}

test('C-16: a onda e os botões por teclado, e o foco fica no botão de tocar', async ({ page }) => {
  await textWithAudio(page, 'Teclado');
  const toggle = card(page).getByRole('button', { name: 'Tocar' });
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(card(page).getByRole('button', { name: 'Tocar' })).toBeFocused();

  await wave(page).focus();
  await page.keyboard.press('End');
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(8);
  await page.keyboard.press('Home');
  await expect.poll(() => seconds(page)).toBe(0);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => seconds(page)).toBe(5);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => seconds(page)).toBe(0);
});
