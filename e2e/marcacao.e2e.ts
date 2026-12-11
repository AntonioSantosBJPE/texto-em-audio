import type { Page } from '@playwright/test';
import { audioFixture, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts, setTimings } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

// Blocos com som de seed/audio/exemplo-1.mp3: 0–1200, 1800–3600, 4200–5700, 6300–8300 ms.
const MP3 = audioFixture('exemplo-1.mp3', 'marcacao-1.mp3');
const TIMINGS: [number, number][] = [
  [0, 1500],
  [1500, 3900],
  [3900, 6000],
  [6000, 8300],
];

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function openMarked(page: Page, title: string) {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  const id = await createText(page, title, { body: 'Um. Dois. Três. Quatro.' });
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(MP3);
  await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-1.mp3');
  await setTimings(title, TIMINGS);
  await page.reload();
  await expect(page.getByText('4/4 frases marcadas')).toBeVisible();
}

test.describe('C-18: ajuste fino e "Ouvir trecho"', () => {
  test('"Ouvir trecho" toca da marca de início à de fim, com 100 ms de margem, e para', async ({ page }) => {
    await openMarked(page, 'Trecho');
    await page.getByRole('button', { name: /Dois\./ }).click();
    await page.evaluate(() => {
      const el = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
      const seen = { min: Number.POSITIVE_INFINITY, max: 0, playing: false, log: [] as number[] };
      (window as unknown as { __seen: typeof seen }).__seen = seen;
      const tick = () => {
        if (el && !el.paused) {
          seen.playing = true;
          seen.log.push(el.currentTime);
          // O primeiro quadro após o play ainda lê 0 (o elemento não aplicou o seek); só vale o que vem depois.
          if (seen.log.length > 1) seen.min = Math.min(seen.min, el.currentTime);
          seen.max = Math.max(seen.max, el.currentTime);
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    await page.getByRole('button', { name: 'Ouvir trecho' }).click();
    await page.waitForFunction(() => {
      const seen = (window as unknown as { __seen: { playing: boolean } }).__seen;
      const el = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
      return seen.playing && el?.paused;
    });
    const seen = await page.evaluate(() => (window as unknown as { __seen: { min: number; max: number } }).__seen);
    expect(seen.min, 'começa na marca de início (1,5 s)').toBeGreaterThanOrEqual(1.4);
    expect(seen.min).toBeLessThanOrEqual(1.7);
    expect(seen.max, 'para até 100 ms depois da marca de fim (3,9 s)').toBeLessThanOrEqual(4.0);
    expect(seen.max, 'chegou perto do fim').toBeGreaterThanOrEqual(3.7);
  });

  test('mexer no fim de uma frase move o início da seguinte e só o Salvar grava', async ({ page }) => {
    await openMarked(page, 'Ajuste');
    await page.getByRole('button', { name: /Dois\./ }).click();
    await page.getByRole('button', { name: 'Fim: mais 0,1 segundo' }).click();
    await expect(page.getByRole('button', { name: /Dois\./ })).toContainText('0:01.5 – 0:04.0');
    await expect(page.getByRole('button', { name: /Três\./ })).toContainText('0:04.0 – 0:06.0');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('status')).toHaveText('Salvo');
    await page.reload();
    await expect(page.getByRole('button', { name: /Três\./ })).toContainText('0:04.0 – 0:06.0');
  });
});
