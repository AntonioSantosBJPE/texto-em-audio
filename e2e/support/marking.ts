import type { Page } from '@playwright/test';
import { audioFixture, TRACK_AUDIO_ELEMENTS } from './audio-files';
import { login } from './auth';
import { setTimings } from './db';
import { expect } from './fixtures';
import { createText } from './texts';

// Blocos com som de seed/audio/exemplo-1.mp3 (8,3 s): 0–1,2 · 1,8–3,6 · 4,2–5,7 · 6,3–8,3. O silêncio entre eles é onde o
// teste aperta o botão.
export const MP3 = audioFixture('exemplo-1.mp3', 'marcacao-1.mp3');
export const BLOCK_ENDS = [1200, 3600, 5700, 8300];

// Texto de quatro frases com o áudio enviado, aberto no passo 3. `timings` grava marcas direto no banco (ponto de partida).
export async function prepare(page: Page, title: string, timings?: ([number, number] | null)[]) {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  const id = await createText(page, title, { body: 'Um. Dois. Três. Quatro.' });
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(MP3);
  await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-1.mp3');
  if (timings !== undefined) {
    await setTimings(title, timings);
    await page.reload();
  }
  return id;
}

export const audioSeconds = (page: Page) =>
  page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.currentTime ?? -1);

// Espera o áudio passar de `seconds` (o teste aperta no silêncio depois do bloco).
export const waitAudio = (page: Page, seconds: number) =>
  page.waitForFunction(
    (target) => ((window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.currentTime ?? 0) >= target,
    seconds,
    { polling: 'raf' },
  );

export const enterMarking = async (page: Page, name: string | RegExp = 'Marcar frases') => {
  await page.getByRole('button', { name }).click();
  await expect(page).toHaveURL(/modo=marcar/);
  await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
};

export const mainButton = (page: Page) => page.locator('#mark-main');
