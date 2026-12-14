import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makeText } from './support/study';
import { expectSentence, next, unravelUrl } from './support/unravel';

const FRASES = 200;

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

type Stats = { swaps: number[]; longTasks: number[]; frames: number[] };

// Do toque na tecla ou no botão até o desenho da frase nova, medido na própria página, e as tarefas longas (> 50 ms) no meio.
async function startMeasuring(page: Page) {
  await page.evaluate(() => {
    const stats: Stats = { swaps: [], longTasks: [], frames: [] };
    (window as unknown as { __stats: Stats }).__stats = stats;
    let started = 0;
    const start = () => {
      started = performance.now();
    };
    window.addEventListener('keydown', start, true);
    window.addEventListener('pointerdown', start, true);
    const sentence = document.querySelector('p[lang]:not([data-translation])') as HTMLElement;
    let last: string | null = sentence.textContent;
    new MutationObserver(() => {
      const text = (document.querySelector('p[lang]:not([data-translation])') as HTMLElement | null)?.textContent;
      if (text === last || started === 0) return;
      last = text ?? null;
      const from = started;
      started = 0;
      // O desenho da frase nova: o quadro seguinte à mudança.
      requestAnimationFrame(() => requestAnimationFrame(() => stats.swaps.push(performance.now() - from)));
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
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

test('C-25: com 200 frases, trocar de frase continua fluido e a lista acompanha a frase atual', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  const { id } = await makeText(page, 'Duzentas frases', { sentences: FRASES });
  await page.goto(unravelUrl(id));
  await expectSentence(page, 1);
  await startMeasuring(page);

  // Setas e botão, 20 trocas de cada, uma depois da outra (o desenho de uma termina antes da seguinte).
  for (let n = 2; n <= 21; n++) {
    // biome-ignore lint/performance/noAwaitInLoops: cada troca é medida sozinha
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, n);
  }
  for (let n = 22; n <= 41; n++) {
    // biome-ignore lint/performance/noAwaitInLoops: cada troca é medida sozinha
    await next(page).click();
    await expectSentence(page, n);
  }
  await expect.poll(async () => (await stats(page)).swaps.length).toBe(40);
  const result = await stats(page);
  const summary = {
    trocas: result.swaps.length,
    medianaMs: Math.round(percentile(result.swaps, 0.5)),
    p95Ms: Math.round(percentile(result.swaps, 0.95)),
    maxMs: Math.round(Math.max(...result.swaps)),
    tarefasLongas: result.longTasks.length,
    maiorTarefaMs: Math.round(Math.max(0, ...result.longTasks)),
    quadrosLongos: result.frames.length,
  };
  test.info().annotations.push({ type: '200 frases', description: JSON.stringify(summary) });
  expect(percentile(result.swaps, 0.95), 'p95 da troca de frase').toBeLessThan(150);
  expect(Math.max(...result.swaps), 'pior troca de frase').toBeLessThan(300);
  expect(Math.max(0, ...result.longTasks), 'maior tarefa longa').toBeLessThan(200);

  // A lista ao lado rola até a frase atual: abrindo no meio, e andando para a frente.
  await page.goto(unravelUrl(id, 150));
  await expectSentence(page, 150);
  const list = page.getByRole('complementary', { name: 'Frases' }).getByRole('list');
  const current = list.locator('[aria-current="true"]');
  const inside = async () =>
    page.evaluate(() => {
      const box = document.querySelector('aside[aria-label="Frases"] ol') as HTMLElement;
      const item = box.querySelector('[aria-current="true"]') as HTMLElement;
      const a = box.getBoundingClientRect();
      const b = item.getBoundingClientRect();
      return b.top >= a.top - 1 && b.bottom <= a.bottom + 1;
    });
  await expect(current).toContainText('Frase 150.');
  expect(await inside(), 'frase 150 dentro da lista aberta direto').toBe(true);
  for (let n = 151; n <= 175; n++) {
    // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, n);
  }
  await expect(current).toContainText('Frase 175.');
  await expect.poll(inside).toBe(true);
  // Voltando muito, a lista volta junto.
  for (let n = 174; n >= 130; n--) {
    // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, n);
  }
  await expect.poll(inside).toBe(true);
  await page.goto(unravelUrl(id, 3));
  await expect(current).toContainText('Frase 3.');
  expect(await inside(), 'frase 3 dentro da lista').toBe(true);
});
