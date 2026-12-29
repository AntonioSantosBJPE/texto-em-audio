import type { Locator, Page } from '@playwright/test';
import { longMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { addPastReviews, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { answers, capture, hardRow, hardSentences, train } from './support/hard';
import {
  addAllCards,
  checkAxeAndScroll,
  detailUrl,
  makeText,
  patchSentences,
  patchText,
  uploadAudio,
} from './support/study';
import { expectSentence, next, pathOf, readPosition, search, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const LONG = 45;
const sentences = (page: Page) => page.locator('main li[data-sentence] > p:first-child');
const rows = (page: Page) => page.locator('main li[data-sentence]');
const openIn = (row: Locator) => row.getByRole('button', { name: 'Abrir no texto' });
const scope = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Escopo' }).getByRole('button', { name, exact: true });
const more = (page: Page) => page.getByRole('button', { name: 'Mostrar mais' });
const line = (page: Page) => page.getByRole('link', { name: /^Frases difíceis/ });
const menuCards = (page: Page) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Cards', exact: true });
const back = (page: Page) => page.getByRole('button', { name: 'Voltar às frases difíceis' });
const notice = (page: Page) =>
  page
    .getByRole('status')
    .filter({ hasText: 'Aberta pelas frases difíceis. O ponto onde você parou no texto não muda.' });
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

// 45 frases difíceis em "Longa" (#viagem) e uma em "Curta" (#aula). A 45ª tem 4 dias com erro e a 31ª, 3: passam à
// frente; as outras ficam na ordem das frases, e a de "Curta", com o erro mais antigo, no fim.
async function longList(page: Page) {
  const long = await makeText(page, 'Longa', { sentences: LONG, tag: 'viagem' });
  await page.goto(detailUrl(long.id));
  await addAllCards(page, LONG);
  const short = await makeText(page, 'Curta', { sentences: 1, tag: 'aula' });
  await page.goto(detailUrl(short.id));
  await addAllCards(page, 1);
  await addPastReviews([
    ...Array.from({ length: LONG }, (_, index) => answers('Longa', index, 'reading', { 3: 1, 2: 1 })).flat(),
    ...answers('Longa', 44, 'reading', { 5: 1, 4: 1 }),
    ...answers('Longa', 30, 'reading', { 4: 1 }),
    ...answers('Curta', 0, 'reading', { 12: 1, 11: 1 }),
  ]);
  return { longId: long.id };
}

// O roteador só guarda a rolagem de quem já disparou `scroll`, que o navegador entrega no quadro seguinte: clicar antes
// disso perde a posição (modelo em `triagem.e2e.ts`).
async function scrollToRow(page: Page, row: Locator) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await row.evaluate(
    (element: HTMLElement) =>
      new Promise<void>((done) => {
        addEventListener('scroll', () => done(), { once: true });
        (document.activeElement as HTMLElement | null)?.blur();
        element.scrollIntoView({ block: 'center' });
      }),
  );
  const y = await scrollY(page);
  expect(y).toBeGreaterThan(0);
  return y;
}

// Filtro #viagem, 40 à vista e a rolagem em "Frase 33.", que só existe depois de "Mostrar mais".
async function openFiltered(page: Page) {
  await page.goto('/cards');
  await line(page).click();
  // A tela Cards tem o mesmo filtro: só depois de a lista abrir o "#viagem" é o dela.
  await expect(rows(page)).toHaveCount(20);
  await scope(page, '#viagem').click();
  await expect.poll(() => search(page)).toEqual({ tag: 'viagem' });
  await expect(rows(page)).toHaveCount(20);
  await more(page).click();
  await expect(rows(page)).toHaveCount(40);
  const row = hardRow(page, 'Frase 33.');
  const y = await scrollToRow(page, row);
  return { row, y };
}

async function expectList(page: Page, row: Locator, y: number) {
  await expect.poll(() => pathOf(page)).toBe('/cards/dificeis');
  expect(search(page)).toEqual({ tag: 'viagem' });
  await expect(rows(page)).toHaveCount(40);
  await expect.poll(() => scrollY(page)).toBe(y);
  await expect(openIn(row)).toBeFocused();
}

test('linha em Cards, ordem, 20 em 20 e filtro na URL: recarregar, voltar e inválido (C-04, C-09)', async ({
  page,
}) => {
  test.slow();
  await login(page);
  await longList(page);
  await page.goto('/cards');
  await expect(line(page)).toHaveText('Frases difíceis46');
  await checkAxeAndScroll(page, 'cards com a linha');
  await capture(page, 'cards-linha');
  await line(page).click();

  await expect(rows(page)).toHaveCount(20);
  await expect(sentences(page).nth(0)).toHaveText('Frase 45.');
  await expect(sentences(page).nth(1)).toHaveText('Frase 31.');
  await expect(sentences(page).nth(2)).toHaveText('Frase 1.');
  await expect(sentences(page).nth(19)).toHaveText('Frase 18.');
  await expect(rows(page).first()).toContainText('Longa · frase 45');
  await expect(rows(page).first()).toContainText('Dias com erro: Leitura 4');
  await checkAxeAndScroll(page, 'lista');
  await capture(page, 'lista');

  // Pelo teclado: o botão segue com o foco enquanto há mais, e no fim o foco vai para a primeira frase nova.
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(40);
  await expect(more(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(46);
  await expect(rows(page).nth(40)).toBeFocused();
  await expect(sentences(page).nth(45)).toHaveText('Frase 1.');
  await expect(rows(page).nth(45)).toContainText('Curta');

  // Trocar de filtro volta a 20; o de fora ("Curta") sai.
  await scope(page, '#viagem').focus();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(20);
  expect(search(page)).toEqual({ tag: 'viagem' });
  await more(page).click();
  await more(page).click();
  await expect(rows(page)).toHaveCount(45);
  await expect(hardRow(page, 'Curta')).toHaveCount(0);

  await page.reload();
  await expect(rows(page)).toHaveCount(20);
  await expect(scope(page, '#viagem')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Cards', exact: true }).last().click();
  await expect(line(page)).toBeVisible();
  await page.goBack();
  await expect(rows(page)).toHaveCount(20);
  expect(search(page)).toEqual({ tag: 'viagem' });

  for (const invalid of ['tag=nao-existe', 'textos=999']) {
    // biome-ignore lint/performance/noAwaitInLoops: uma URL de cada vez
    await page.goto(`/cards/dificeis?${invalid}`);
    await expect(rows(page)).toHaveCount(20);
    await expect.poll(() => search(page)).toEqual({});
    await expect(scope(page, 'Todos')).toHaveAttribute('aria-pressed', 'true');
  }

  await scope(page, '#aula').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText('Nada para treinar: falta tradução ou áudio marcado.')).toBeVisible();
});

test('sem tradução a frase fica fora do treino, e o texto arquivado sai da lista (C-04)', async ({ page }) => {
  await login(page);
  await hardSentences(page);
  await patchSentences('Outro', 0, [{ translation: '' }]);
  await page.goto('/cards/dificeis');
  await expect(sentences(page)).toHaveText(['Frase 2.', 'Frase 3.', 'Frase 1.']);
  await expect(hardRow(page, 'Outro')).toContainText('Falta a tradução; fica fora do treino');
  await expect(train(page, 2)).toBeVisible();
  await checkAxeAndScroll(page, 'lista com frase sem tradução');
  await capture(page, 'lista-falta');

  await patchText('Outro', { archived: true });
  await page.reload();
  await expect(sentences(page)).toHaveText(['Frase 2.', 'Frase 3.']);
});

type Sound = { paused: boolean; time: number; played: [number, number][] };
const sound = (page: Page) =>
  page.evaluate((): Sound => {
    const [audio] = (window as unknown as { __audios: HTMLAudioElement[] }).__audios;
    if (!audio) return { paused: true, time: -1, played: [] };
    return {
      paused: audio.paused,
      time: audio.currentTime,
      played: Array.from({ length: audio.played.length }, (_, i) => [audio.played.start(i), audio.played.end(i)]),
    };
  });

test('Ouvir toca só o trecho da frase, um por vez, sem pausar o que tocava ao entrar (C-05)', async ({ page }) => {
  await page.addInitScript(TRACK_AUDIO_ELEMENTS);
  await login(page);
  await hardSentences(page);
  // Um terceiro texto, com áudio longo, tocando no player.
  const playing = await makeText(page, 'Tocando', { sentences: 1 });
  await uploadAudio(page, playing.id, longMp3('marcacao-1.mp3'));
  const card = page.getByRole('group', { name: 'Áudio da variante' });
  await card.getByRole('button', { name: 'Tocar' }).click();
  await expect.poll(async () => (await sound(page)).time).toBeGreaterThan(0);

  await menuCards(page).click();
  await line(page).click();
  await expect(sentences(page).nth(1)).toHaveText('Frase 3.');
  const entered = await sound(page);
  expect(entered.paused, 'entrar não pausa').toBe(false);
  await expect.poll(async () => (await sound(page)).time).toBeGreaterThan(entered.time);

  // A 2ª linha: o trecho 4,2–5,7 s, e nada além dele.
  const second = rows(page).nth(1);
  const stop = page.getByRole('button', { name: 'Parar a frase' });
  await second.getByRole('button', { name: 'Ouvir' }).click();
  await expect(second.getByRole('button', { name: 'Parar a frase' })).toBeVisible();
  await expect(stop).toHaveCount(1);
  await capture(page, 'lista-tocando');
  await expect(second.getByRole('button', { name: 'Ouvir' })).toBeVisible();
  const { played, paused } = await sound(page);
  expect(paused).toBe(true);
  expect(played, 'um só pedaço tocado').toHaveLength(1);
  const [[start, end] = [-1, -1]] = played;
  expect(start).toBeGreaterThanOrEqual(4.1);
  expect(start).toBeLessThanOrEqual(4.4);
  expect(end).toBeGreaterThanOrEqual(5.5);
  expect(end).toBeLessThanOrEqual(5.8);

  // Duas frases do mesmo áudio: só a última pedida aparece tocando.
  await second.getByRole('button', { name: 'Ouvir' }).click();
  await expect(second.getByRole('button', { name: 'Parar a frase' })).toBeVisible();
  await rows(page).nth(0).getByRole('button', { name: 'Ouvir' }).click();
  await expect(rows(page).nth(0).getByRole('button', { name: 'Parar a frase' })).toBeVisible();
  await expect(stop).toHaveCount(1);

  // Sair da tela para o trecho.
  await page.getByRole('link', { name: 'Cards', exact: true }).last().click();
  await expect(line(page)).toBeVisible();
  await expect.poll(async () => (await sound(page)).paused).toBe(true);
});

test('abrir no texto e voltar pela seta, pelo aviso e pelo navegador, sem gravar a posição (C-06)', async ({
  page,
}) => {
  test.slow();
  await login(page);
  const { longId } = await longList(page);
  await page.goto(unravelUrl(longId));
  await next(page).click();
  await expectSentence(page, 2);
  await expect.poll(() => readPosition('Longa')).toBe(2);

  const { row, y } = await openFiltered(page);
  for (const [how, leave] of [
    ['seta', () => back(page).first().click()],
    ['aviso', () => back(page).last().click()],
    ['navegador', () => page.goBack()],
  ] as const) {
    // biome-ignore-start lint/performance/noAwaitInLoops: uma volta depois da outra
    await test.step(how, async () => {
      await openIn(row).click();
      await expect.poll(() => pathOf(page)).toBe(`/textos/${longId}/desvendar`);
      await expectSentence(page, 33);
      await expect(notice(page)).toBeVisible();
      await expect(back(page)).toHaveCount(2);
      if (how === 'seta') {
        // O ponteiro fica onde "Abrir no texto" foi tocado, em cima de "Nos cards": o axe mediria o realce do hover.
        await page.mouse.move(0, 0);
        await checkAxeAndScroll(page, 'consulta vinda das frases difíceis');
        await capture(page, 'desvendar-pela-lista');
      }
      // Trocar de frase na consulta não grava a posição nem empilha outra volta.
      await next(page).click();
      await expectSentence(page, 34);
      await leave();
      await expectList(page, row, y);
      expect(await readPosition('Longa')).toBe(2);
    });
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  // Uma entrada só: voltar dali leva aos Cards.
  await page.goBack();
  await expect.poll(() => pathOf(page)).toBe('/cards');
});

// Segura a leitura do texto: a lista continua à mostra com o histórico já no Desvendar, onde cabe o segundo toque.
async function slowText(page: Page, textId: string) {
  await page.route('**/_serverFn/**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET' && request.url().includes(textId))
      await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
}

const TAPS = [
  ['toque simples', (button: Locator) => button.click()],
  ['dois toques seguidos', (button: Locator) => button.dblclick()],
  [
    'dois toques com 200 ms',
    async (button: Locator) => {
      await button.click();
      await button.page().waitForTimeout(200);
      await button.click();
    },
  ],
] as const;

for (const [how, tap] of TAPS) {
  test(`${how} em "Abrir no texto": uma volta só devolve a lista como estava (C-06)`, async ({ page }) => {
    test.slow();
    await login(page);
    const { longId } = await longList(page);
    const { row, y } = await openFiltered(page);
    await slowText(page, longId);
    await tap(openIn(row));
    await expectSentence(page, 33);
    await page.goBack();
    await expectList(page, row, y);
  });
}

test('só com o teclado: tradução, abrir no texto e voltar, com o foco no lugar (C-09)', async ({ page }) => {
  await login(page);
  const { trainId } = await hardSentences(page);
  await page.goto('/cards/dificeis');
  const row = rows(page).nth(1);
  const see = row.getByRole('button', { name: 'Ver tradução' });
  await see.focus();
  await page.keyboard.press('Enter');
  await expect(row.getByText('Tradução 3.')).toBeFocused();
  await openIn(row).focus();
  await page.keyboard.press('Enter');
  await expectSentence(page, 3);
  expect(pathOf(page)).toBe(`/textos/${trainId}/desvendar`);
  await back(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(openIn(row)).toBeFocused();
  await expect(row.getByText('Tradução 3.')).toBeVisible();
});
