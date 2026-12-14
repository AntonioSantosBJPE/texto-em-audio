import type { Page, Route } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, makeText } from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Frases curtas e separadas no áudio de exemplo (8,3 s): 0–0,6 · 1,8–3,3 · 4,2–5,7. O que soa é medido no elemento de
// áudio de verdade: cada posição em que ele estava tocando e cada pedido de `play`.
const CLIPS: [number, number][] = [
  [0, 600],
  [1800, 3300],
  [4200, 5700],
];

type Heard = { audios: HTMLAudioElement[]; times: number[]; plays: number[] };
const TRACK_SOUND = () => {
  const Original = window.Audio;
  const heard: Heard = { audios: [], times: [], plays: [] };
  (window as unknown as { __heard: Heard }).__heard = heard;
  window.Audio = function trackedAudio(this: unknown, ...args: ConstructorParameters<typeof Audio>) {
    const element = new Original(...args);
    heard.audios.push(element);
    element.addEventListener('playing', () => heard.plays.push(element.currentTime));
    element.addEventListener('timeupdate', () => {
      if (!element.paused) heard.times.push(element.currentTime);
    });
    return element;
  } as unknown as typeof Audio;
};

const heard = (page: Page) =>
  page.evaluate(() => {
    const { audios, times, plays } = (window as unknown as { __heard: Heard }).__heard;
    return { times, plays, paused: audios.every((audio) => audio.paused), count: audios.length };
  });

const sentenceButton = (page: Page, n: number) => page.getByRole('button', { name: new RegExp(`Frase ${n}\\.`) });
// A linha que toca ganha o fundo de destaque.
const isPlaying = (page: Page, n: number) =>
  sentenceButton(page, n).evaluate((node) => node.className.includes('bg-highlight-soft'));

async function openWithClips(page: Page, title: string) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const { id } = await makeText(page, title, { audio: true, timings: CLIPS });
  return id;
}

test.describe('C-06: ouvir uma frase no Detalhe', () => {
  test('toca só a frase, do início ao fim dela, e para sozinho', async ({ page }) => {
    const id = await openWithClips(page, 'Ouvir uma frase');
    await page.goto(detailUrl(id));
    await sentenceButton(page, 2).click();
    await expect.poll(() => isPlaying(page, 2)).toBe(true);
    expect(await isPlaying(page, 1)).toBe(false);
    // No fim do trecho o áudio para e a marca some, sem ninguém pedir.
    await expect.poll(() => isPlaying(page, 2)).toBe(false);
    const result = await heard(page);
    expect(result.paused).toBe(true);
    expect(result.times.length).toBeGreaterThan(0);
    // Só o trecho da frase 2 (1,8 a 3,3 s) soou: nada antes dele, nada depois.
    expect(Math.min(...result.times)).toBeGreaterThanOrEqual(1.7);
    expect(Math.max(...result.times)).toBeLessThanOrEqual(3.5);
    expect(result.plays.every((at) => at >= 1.7 && at <= 3.3)).toBe(true);
  });

  test('com a primeira resposta do áudio retida, tocar em outra frase faz só a segunda soar', async ({ page }) => {
    const id = await openWithClips(page, 'Resposta retida');
    await page.goto(detailUrl(id));

    // Segura toda resposta do servidor que traz o endereço do áudio (o pedido do motor leva `variantIds`).
    const held: Route[] = [];
    await page.route(
      (url) => url.pathname.startsWith('/_serverFn/'),
      async (route) => {
        if (route.request().postData()?.includes('variantIds')) held.push(route);
        else await route.continue();
      },
    );
    await sentenceButton(page, 1).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await sentenceButton(page, 3).click();
    // Nada soa enquanto a primeira resposta não chega.
    expect((await heard(page)).plays).toEqual([]);

    await page.unroute('**/*');
    const releasing = held.splice(0).map((route) => route.continue());
    await Promise.all(releasing);
    await expect.poll(() => isPlaying(page, 3)).toBe(true);
    expect(await isPlaying(page, 1)).toBe(false);
    await expect.poll(() => isPlaying(page, 3), { timeout: 10_000 }).toBe(false);

    // Só a frase 3 (4,2 a 5,7 s) soou; a frase 1 (0 a 0,6 s) nunca.
    const result = await heard(page);
    expect(result.paused).toBe(true);
    expect(result.times.length).toBeGreaterThan(0);
    expect(Math.min(...result.times)).toBeGreaterThanOrEqual(4.1);
    expect(result.plays.length).toBeGreaterThan(0);
    expect(result.plays.every((at) => at >= 4.1)).toBe(true);
  });
});
