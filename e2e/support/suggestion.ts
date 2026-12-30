import type { Page } from '@playwright/test';
import { TRACK_AUDIO_ELEMENTS } from './audio-files';
import { login } from './auth';
import { expect } from './fixtures';
import { addText } from './marking';

// Falas de exemplo-1.mp3 começam aqui, depois de cada pausa (s: 0, 1,8, 4,2 e 6,3; o áudio acaba em 8,3).
export const SPEECH_STARTS_MS = [0, 1800, 4200, 6300];
export const AUDIO_END_MS = 8300;

// Maiúscula no começo: sem ela o divisor não separa as frases.
const sentence = (letters: number) => `A${'a'.repeat(letters - 1)}.`;
// Frases do tamanho das falas: nenhuma fica em dúvida.
export const PROPORTIONAL = [12, 18, 15, 20].map(sentence).join(' ');
// Tamanhos sem relação com as falas: as três primeiras saem com "Conferir".
export const LOPSIDED = [40, 5, 5, 20].map(sentence).join(' ');

export const suggestButton = (page: Page) => page.getByRole('button', { name: 'Sugerir tempos' });

export const isAudioFile = (page: Page) => (url: URL) =>
  url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/');

export async function prepareSuggestion(page: Page, title: string, body: string = PROPORTIONAL) {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  const id = await addText(page, title, undefined, { body });
  await expect(suggestButton(page)).toBeVisible();
  return id;
}

export const readyNotice = (page: Page) =>
  page.getByRole('button', { name: 'Desfazer sugestão' }).locator('xpath=ancestor::*[@tabindex="-1"][1]');
