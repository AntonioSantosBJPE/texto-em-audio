import type { Page } from '@playwright/test';
import { login } from './support/auth';
import {
  addPastReviews,
  countCardReviews,
  countCountedReviews,
  readCardRows,
  resetSettings,
  resetTexts,
} from './support/db';
import { expect, test } from './support/fixtures';
import { answers, capture, hardRow, hardSentences, openFilteredList, train } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { expectSentence, pathOf, search } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const position = (page: Page, n: number, total: number) =>
  page.getByRole('heading', { name: new RegExp(`card ${n} de ${total}$`) });
const right = (page: Page) => page.getByRole('button', { name: /Acertei$/ });
const original = (page: Page) => page.getByText(/^Frase \d\.$/);
const banner = (page: Page) => page.getByText('embaralhado · não altera o agendamento');

// Revela e diz o que veio: o tipo e a frase ("Escuta Frase 2."). A ordem é embaralhada.
async function reveal(page: Page, n: number, total: number) {
  await expect(position(page, n, total)).toBeFocused();
  const kind = (await position(page, n, total).textContent())?.split(',')[0];
  await page.keyboard.press('Space');
  await expect(right(page)).toBeVisible();
  return `${kind} ${await original(page).textContent()}`;
}

async function answer(page: Page, n: number, total: number, key: '1' | '2') {
  const seen = await reveal(page, n, total);
  await page.keyboard.press(key);
  return seen;
}

async function start(page: Page) {
  await login(page);
  const made = await hardSentences(page);
  await openFilteredList(page);
  return made;
}

test('treina só o filtro e os tipos não superados, desfaz e volta à lista sem mudar nada (C-07)', async ({ page }) => {
  await start(page);
  const before = await readCardRows();
  const counted = await countCountedReviews();
  await train(page, 2).click();
  await expect(banner(page)).toBeVisible();
  expect(pathOf(page)).toBe('/cards/estudo-livre');
  expect(search(page)).toEqual({ dificeis: '1', tag: 'viagem' });
  await checkAxeAndScroll(page, 'treino das frases difíceis');
  await capture(page, 'treino-topo');

  const first = await answer(page, 1, 2, '2');
  await expect(position(page, 2, 2)).toBeFocused();
  await page.getByRole('button', { name: 'Desfazer “Acertei”' }).click();
  await expect(position(page, 1, 2)).toBeVisible();
  await expect(page.getByRole('region', { name: /Tradução/ })).toBeFocused();
  await page.keyboard.press('2');
  const second = await answer(page, 2, 2, '2');
  expect([first, second].sort()).toEqual(['Escuta Frase 2.', 'Leitura Frase 3.']);

  await expect(page.getByRole('heading', { name: '2 cards revisados' })).toBeFocused();
  await expect(page.getByText('Frases difíceis · treino concluído')).toBeVisible();
  await expect(page.getByText('A frase sai quando você acertar na revisão.')).toBeVisible();
  await checkAxeAndScroll(page, 'fim do treino');
  await capture(page, 'treino-fim');
  // Três respostas do estudo livre, uma desfeita.
  await expect.poll(() => countCardReviews({ free: true })).toBe(3);
  await expect.poll(countCountedReviews).toBe(counted + 2);

  await page.getByRole('link', { name: 'Voltar às frases difíceis' }).click();
  await expect(train(page, 2)).toBeVisible();
  expect(pathOf(page)).toBe('/cards/dificeis');
  expect(search(page)).toEqual({ tag: 'viagem' });
  await expect(hardRow(page, 'Frase 2.')).toContainText('Dias com erro: Escuta 3 · Leitura 1');
  await expect(hardRow(page, 'Frase 3.')).toContainText('Dias com erro: Leitura 2');
  expect(await readCardRows()).toEqual(before);
  // O treino não ficou para trás no histórico.
  await page.goBack();
  await expect.poll(() => pathOf(page)).toMatch(/^\/cards(\/dificeis)?$/);
});

test('recarregar refaz o treino pela regra de agora, e sair volta à lista (C-07)', async ({ page }) => {
  await start(page);
  await train(page, 2).click();
  await answer(page, 1, 2, '2');
  await expect(position(page, 2, 2)).toBeFocused();
  // A frase 1 ganha o segundo dia de erro: só uma leitura nova a traz.
  await addPastReviews(answers('Treino', 0, 'reading', { 2: 1 }));
  await page.reload();
  await expect(position(page, 1, 3)).toBeVisible();
  await page.getByRole('link', { name: 'Sair da sessão' }).click();
  await expect(train(page, 3)).toBeVisible();
  expect(search(page)).toEqual({ tag: 'viagem' });
});

test('abrir no texto e voltar continua o mesmo treino (C-07)', async ({ page }) => {
  const { trainId } = await start(page);
  await train(page, 2).click();
  await answer(page, 1, 2, '2');
  const seen = await reveal(page, 2, 2);
  // Nenhum dos dois cards do treino é da primeira frase do texto.
  const sentence = Number(seen.match(/\d/)?.[0]);
  // Um baralho relido teria três cards; o guardado segue com dois.
  await addPastReviews(answers('Treino', 0, 'reading', { 2: 1 }));
  await page.getByRole('button', { name: new RegExp(`^Abrir no texto: .* · Treino · frase 0${sentence}$`) }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aberta pelos cards.' })).toBeVisible();
  await expectSentence(page, sentence);
  expect(pathOf(page)).toBe(`/textos/${trainId}/desvendar`);

  await page.getByRole('button', { name: 'Voltar ao estudo livre' }).first().click();
  await expect(position(page, 2, 2)).toBeVisible();
  await expect(original(page)).toHaveText(`Frase ${sentence}.`);
  await expect(banner(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desfazer “Acertei”' })).toBeVisible();
  expect(search(page)).toEqual({ dificeis: '1', tag: 'viagem' });
});
