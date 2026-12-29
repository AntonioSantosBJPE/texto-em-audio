import type { Page } from '@playwright/test';
import { animationsSettled } from './axe';
import { addPastReviews, type PastReview } from './db';
import { expect } from './fixtures';
import { addAllCards, detailUrl, makeText } from './study';
import { CLIPS } from './unravel';

// Duas frases difíceis em "Treino" (#viagem) e uma em "Outro" (#aula), todas treináveis. A frase 1 de "Treino" não é
// difícil. Na frase 2 a Leitura já foi superada (só a Escuta vai ao treino); na 3 só a Leitura errou.
export async function hardSentences(page: Page) {
  const audio = { sentences: 3, audio: true, timings: CLIPS.slice(0, 3) };
  const train = await makeText(page, 'Treino', { ...audio, tag: 'viagem' });
  await page.goto(detailUrl(train.id));
  await addAllCards(page, 3);
  const other = await makeText(page, 'Outro', { sentences: 1, audio: true, timings: CLIPS.slice(0, 1), tag: 'aula' });
  await page.goto(detailUrl(other.id));
  await addAllCards(page, 1);
  await addPastReviews([
    ...answers('Treino', 1, 'listening', { 10: 1, 9: 1, 8: 1 }),
    ...answers('Treino', 1, 'reading', { 7: 1, 6: 3, 5: 3 }),
    ...answers('Treino', 2, 'reading', { 4: 1, 3: 1 }),
    ...answers('Treino', 0, 'reading', { 4: 1 }),
    ...answers('Outro', 0, 'reading', { 12: 1, 11: 1 }),
  ]);
  return { trainId: train.id };
}

// `days`: há quantos dias, com a nota daquele dia.
export function answers(
  title: string,
  sentence: number,
  kind: PastReview['kind'],
  days: Record<number, PastReview['rating']>,
): PastReview[] {
  return Object.entries(days).map(([daysAgo, rating]) => ({
    title,
    sentence,
    kind,
    rating,
    daysAgo: Number(daysAgo),
  }));
}

export const hardRow = (page: Page, sentence: string) => page.getByRole('listitem').filter({ hasText: sentence });
export const train = (page: Page, count: number) => page.getByRole('link', { name: `Treinar ${count} frases` });

// Cards → lista → filtro por #viagem, onde o botão conta só as duas frases do filtro.
export async function openFilteredList(page: Page) {
  await page.goto('/cards');
  await page.getByRole('link', { name: /^Frases difíceis/ }).click();
  await expect(train(page, 3)).toBeVisible();
  await page.getByRole('group', { name: 'Escopo' }).getByRole('button', { name: '#viagem' }).click();
  await expect(train(page, 2)).toBeVisible();
  await expect(hardRow(page, 'Frase 2.')).toContainText('Dias com erro: Escuta 3 · Leitura 1');
}

// Capturas para conferir com o protótipo, só quando pedidas (`CAPTURAS=<pasta>`): as duas larguras e os dois temas.
export async function capture(page: Page, name: string) {
  const dir = process.env.CAPTURAS;
  if (dir === undefined) return;
  for (const theme of ['claro', 'escuro'] as const) {
    for (const width of [1280, 390] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, combinação por combinação
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'escuro');
      await animationsSettled(page);
      await page.screenshot({ path: `${dir}/${name}-${width}-${theme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}
