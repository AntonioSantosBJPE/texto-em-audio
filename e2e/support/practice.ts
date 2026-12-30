import type { Page } from '@playwright/test';
import { E2E_ORIGIN } from './env';
import { expect } from './fixtures';

// Apoio dos e2e do Praticar: o som é medido no elemento de áudio de verdade (ver `TRACK_SOUND` em `unravel.ts`).
// Com as cores ligadas o clique no meio de uma frase cai numa palavra e abre o quadro dela (spec 2.2, D21): quem testa o
// toque na frase as desliga.
export const colorsOff = (page: Page) =>
  page.context().addCookies([{ name: 'word-colors', value: 'off', url: E2E_ORIGIN }]);

export const practiceUrl = (id: string, variante?: string) =>
  `/textos/${id}/praticar${variante === undefined ? '' : `?variante=${variante}`}`;

export const dominateUrl = (id: string, query = '') => `/textos/${id}/dominar${query === '' ? '' : `?${query}`}`;
// O estado sob o anel ("vez 2 de 5", "restam 14:20 · 3 vezes") e o valor da caixa "Repetir".
export const repeatStatus = (page: Page) => page.locator('[data-repeat-status]');
export const repeatValue = (page: Page) => page.locator('[data-repeat-value]');

export const sentenceBtn = (page: Page, n: number) => page.locator(`[data-sentence="${n - 1}"]`);
export const playBtn = (page: Page) => page.getByRole('button', { name: /^(Tocar|Pausar|Carregando)$/ });
export const loopBtn = (page: Page) => page.getByRole('button', { name: 'Repetir a frase' });
export const speedBtn = (page: Page) => page.getByRole('button', { name: /^Velocidade / });
export const modes = (page: Page) => page.getByRole('navigation', { name: 'Modo' });
export const counter = (page: Page) => page.getByRole('status').filter({ hasText: /^\d+\s*escuta/ });

// Posição e estado do elemento de áudio da página.
export const audioState = (page: Page) =>
  page.evaluate(() => {
    const { audios } = (window as unknown as { __heard: { audios: HTMLAudioElement[] } }).__heard;
    const audio = audios[0];
    return {
      at: audio?.currentTime ?? -1,
      paused: audio?.paused ?? true,
      rate: audio?.playbackRate ?? 0,
      pitch: audio?.preservesPitch ?? false,
      loaded: (audio?.readyState ?? 0) >= HTMLMediaElement.HAVE_METADATA,
    };
  });

// Espera a tela pronta: o texto na tela e o áudio da sessão carregado (pausado no começo).
export async function expectReady(page: Page) {
  await expect(playBtn(page)).toBeVisible();
  await expect.poll(async () => (await audioState(page)).loaded).toBe(true);
}
