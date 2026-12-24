import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, colorsOff, expectReady, playBtn, practiceUrl, sentenceBtn } from './support/practice';
import { makeText } from './support/study';
import { TRACK_SOUND } from './support/unravel';

const FRASES = 200;
// 200 frases de 40 ms cobrindo os primeiros 8 s do áudio de exemplo (8,3 s).
const TIMINGS: [number, number][] = Array.from({ length: FRASES }, (_, index) => [index * 40, index * 40 + 40]);

test.beforeEach(async ({ page }) => colorsOff(page));
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

type Stats = { swaps: number[]; longTasks: number[]; frames: number[]; lights: number };

// Do clique até o desenho da frase acesa, medido na própria página, e as tarefas longas (> 50 ms) no meio.
async function startMeasuring(page: Page) {
  await page.evaluate(() => {
    const stats: Stats = { swaps: [], longTasks: [], frames: [], lights: 0 };
    (window as unknown as { __stats: Stats }).__stats = stats;
    let started = 0;
    let lit = document.querySelector('[data-sentence][aria-current="true"]');
    window.addEventListener(
      'pointerdown',
      () => {
        started = performance.now();
      },
      true,
    );
    new MutationObserver(() => {
      const now = document.querySelector('[data-sentence][aria-current="true"]');
      if (now === lit) return;
      lit = now;
      stats.lights += 1;
      if (started === 0) return;
      const from = started;
      started = 0;
      requestAnimationFrame(() => requestAnimationFrame(() => stats.swaps.push(performance.now() - from)));
    }).observe(document.body, { attributes: true, attributeFilter: ['aria-current'], subtree: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stats.longTasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) stats.frames.push(entry.duration);
    }).observe({ type: 'long-animation-frame', buffered: true });
  });
}

const stats = (page: Page) => page.evaluate(() => (window as unknown as { __stats: Stats }).__stats);
const percentile = (values: number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;

test('C-19: com 200 frases, o karaokê e o pulo continuam fluidos (medido, sem carga artificial)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const { id } = await makeText(page, 'Praticar duzentas', { sentences: FRASES, audio: true, timings: TIMINGS });
  await page.goto(practiceUrl(id));
  await expectReady(page);
  await expect(sentenceBtn(page, FRASES)).toHaveText(`Frase ${FRASES}.`);
  await startMeasuring(page);

  // Cliques de verdade em frases espalhadas pelo texto e na barra: cada um pula, toca e acende a frase.
  const picks = [150, 20, 90, 3, 199, 60, 120, 10, 175, 40];
  for (const n of picks) {
    // biome-ignore lint/performance/noAwaitInLoops: cada pulo é medido sozinho
    await sentenceBtn(page, n).click();
    await expect(sentenceBtn(page, n)).toHaveAttribute('aria-current', 'true');
  }
  for (const n of [5, 100, 180, 30, 70]) {
    // biome-ignore lint/performance/noAwaitInLoops: cada pulo é medido sozinho
    await page.locator(`[data-track="${n - 1}"]`).click();
    await expect(sentenceBtn(page, n)).toHaveAttribute('aria-current', 'true');
  }
  // E o karaokê andando sozinho: de uma frase a 1,25× por uns segundos, as frases acendem uma a uma.
  await page.keyboard.press('+');
  await sentenceBtn(page, 1).click();
  const lightsBefore = (await stats(page)).lights;
  await expect.poll(async () => (await audioState(page)).at, { timeout: 15_000, intervals: [100] }).toBeGreaterThan(5);
  await playBtn(page).click();
  await expect(playBtn(page)).toHaveAccessibleName('Tocar');
  // Do ponto 0 a 5 s passam 125 frases de 40 ms: o karaokê acendeu a grande maioria delas, sem engasgar.
  expect((await stats(page)).lights - lightsBefore, 'frases acesas pelo karaokê').toBeGreaterThan(60);

  const result = await stats(page);
  const summary = {
    pulos: result.swaps.length,
    medianaMs: Math.round(percentile(result.swaps, 0.5)),
    p95Ms: Math.round(percentile(result.swaps, 0.95)),
    maxMs: Math.round(Math.max(...result.swaps)),
    tarefasLongas: result.longTasks.length,
    maiorTarefaMs: Math.round(Math.max(0, ...result.longTasks)),
    quadrosLongos: result.frames.length,
  };
  test.info().annotations.push({ type: '200 frases', description: JSON.stringify(summary) });
  expect(result.swaps.length).toBeGreaterThanOrEqual(picks.length + 5);
  expect(percentile(result.swaps, 0.95), 'p95 do pulo').toBeLessThan(150);
  expect(Math.max(...result.swaps), 'pior pulo').toBeLessThan(300);
  expect(Math.max(0, ...result.longTasks), 'maior tarefa longa').toBeLessThan(200);
});
