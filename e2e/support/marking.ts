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

// Mais um texto de quatro frases com o áudio enviado, aberto no passo 3 (a pessoa já entrou). `timings` grava marcas direto
// no banco (ponto de partida). `body` troca as frases.
export async function addText(
  page: Page,
  title: string,
  timings?: ([number, number] | null)[],
  options: { body?: string } = {},
) {
  const id = await createText(page, title, { body: options.body ?? 'Um. Dois. Três. Quatro.' });
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(MP3);
  await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-1.mp3');
  if (timings !== undefined) {
    await setTimings(title, timings);
    await page.reload();
  }
  return id;
}

// Texto de quatro frases com o áudio enviado, aberto no passo 3, depois de entrar na conta.
export async function prepare(page: Page, title: string, timings?: ([number, number] | null)[]) {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  return addText(page, title, timings);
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

// Uma segunda aba do mesmo navegador (mesma sessão), com o áudio rastreado. A hidratação é esperada à mão: a aba não
// passa pelo fixture.
export async function openSecondTab(page: Page, url: string): Promise<Page> {
  const other = await page.context().newPage();
  await other.addInitScript(TRACK_AUDIO_ELEMENTS);
  await other.goto(url);
  await other.waitForFunction(() =>
    [...document.body.querySelectorAll('*')].some((node) =>
      Object.keys(node).some((key) => key.startsWith('__reactFiber')),
    ),
  );
  return other;
}

// Entra na marcação a 1× e marca as `count` primeiras frases com o espaço, cada uma no silêncio depois do bloco; pausa e
// deixa as marcas na tela (o Salvar é de quem chama).
export async function markFirst(page: Page, count: number, name: string | RegExp = 'Marcar frases') {
  await enterMarking(page, name);
  await page.getByRole('button', { name: '1×' }).click();
  await page.keyboard.press('Space');
  for (let index = 0; index < count; index++) {
    // biome-ignore lint/performance/noAwaitInLoops: as marcas seguem o áudio, uma de cada vez
    await waitAudio(page, (BLOCK_ENDS[index] ?? 0) / 1000 + 0.1);
    await page.keyboard.press('Space');
  }
  await page.getByRole('button', { name: 'Pausar' }).click();
}

export const savedCount = (page: Page, marked: number, total = 4) =>
  expect(page.getByText(`${marked}/${total} frases marcadas`).locator('visible=true')).toBeVisible();
