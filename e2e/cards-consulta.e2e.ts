import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { keepCards, readCardRows, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  addAllCards,
  addVariant,
  checkAxeAndScroll,
  detailUrl,
  makeText,
  moveSentenceToSecondVariant,
  patchText,
  variantIds,
} from './support/study';
import {
  expectSentence,
  next,
  previous,
  readPosition,
  removeSentenceAt,
  search,
  sentenceText,
  unravelUrl,
} from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const OFFLINE = /Failed to load resource|net::ERR|Failed to fetch|dynamically imported module|\/_serverFn\//;
const TITLE = 'Consulta';

const show = (page: Page) => page.getByRole('button', { name: 'Mostrar resposta' });
const link = (page: Page) => page.getByRole('button', { name: /^Abrir no texto: #\d+ · Consulta · frase \d\d$/ });
const counter = (page: Page, text: string) => page.getByText(new RegExp(`^${text} · \\d\\d:\\d\\d$`));
const cardSentence = (page: Page) => page.getByText(/^Frase \d\.$/);
const status = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const notice = (page: Page) => status(page, 'Aberta pelos cards. O ponto onde você parou no texto não muda.');
const gone = (page: Page) => status(page, 'Esta frase não está mais no texto. O ponto onde você parou não muda.');
const failure = (page: Page) => page.getByText('Não foi possível carregar o texto');
// A seta do topo e o botão do aviso têm o mesmo nome: a seta vem primeiro.
const backTo = (page: Page, name = 'Voltar à revisão') => page.getByRole('button', { name });
const undo = (page: Page) => page.getByRole('button', { name: 'Desfazer “Fácil”' });

async function textWithCards(page: Page, sentences: number) {
  const { id } = await makeText(page, TITLE, { sentences });
  await page.goto(detailUrl(id));
  await addAllCards(page, sentences);
  await keepCards('reading');
  return id;
}

const numberOnCard = async (page: Page) => Number((await cardSentence(page).textContent())?.match(/\d/)?.[0]);

async function reveal(page: Page) {
  await show(page).click();
  await expect(link(page)).toBeVisible();
}

async function answerEasy(page: Page) {
  await reveal(page);
  await page.getByRole('button', { name: /Fácil$/ }).click();
  await expect(show(page)).toBeVisible();
}

// Responde ao primeiro e revela um card do meio cuja frase não é a primeira do texto.
async function revealOneInTheMiddle(page: Page, total: number) {
  await expect(counter(page, `1/${total}`)).toBeVisible();
  await expect(link(page)).toHaveCount(0);
  await answerEasy(page);
  let done = 1;
  if ((await numberOnCard(page)) === 1) {
    await answerEasy(page);
    done = 2;
  }
  await reveal(page);
  return { n: await numberOnCard(page), at: `${done + 1}/${total}`, done };
}

async function open(page: Page, id: string, n: number) {
  await link(page).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/textos/${id}/desvendar`);
  await expectSentence(page, n);
}

async function expectSameCard(page: Page, at: string, n: number) {
  await expect.poll(() => new URL(page.url()).pathname).toBe('/cards/revisar');
  await expect(counter(page, at)).toBeVisible();
  await expect(cardSentence(page)).toHaveText(`Frase ${n}.`);
  await expect(link(page)).toBeVisible();
  await expect(undo(page)).toBeVisible();
}

test('abre na frase do card e volta pela seta, pelo aviso e pelo navegador, sem gravar a posição (C-09 a C-11)', async ({
  page,
}) => {
  // Percorre as três voltas e o recarregamento numa sessão só.
  test.slow();
  await login(page);
  const id = await textWithCards(page, 4);
  await page.goto(unravelUrl(id));
  await next(page).click();
  await expectSentence(page, 2);
  await expect.poll(() => readPosition(TITLE)).toBe(2);
  await page.goto('/cards/revisar');
  const { n, at, done } = await revealOneInTheMiddle(page, 4);

  await open(page, id, n);
  await expect(notice(page)).toBeVisible();
  await expect(backTo(page)).toHaveCount(2);
  await checkAxeAndScroll(page, 'consulta vinda da revisão');
  // Troca de frase e vai até o fim: a volta continua sendo um passo só, e nada é gravado.
  await previous(page).click();
  await expectSentence(page, n - 1);
  await expect(notice(page)).toBeVisible();
  for (let at_ = n - 1; at_ < 4; at_++) {
    // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem
    await next(page).click();
    await expectSentence(page, at_ + 1);
  }
  await next(page).click();
  await expect(page.getByRole('heading', { name: /^Você chegou ao fim/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await readPosition(TITLE)).toBe(2);
  await backTo(page).last().click();
  await expectSameCard(page, at, n);

  await open(page, id, n);
  await backTo(page).first().click();
  await expectSameCard(page, at, n);

  await open(page, id, n);
  // Trocar de modo substitui a entrada e leva a origem.
  await page.getByRole('navigation', { name: 'Modo' }).getByRole('link', { name: 'Praticar' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/textos/${id}/praticar`);
  await page.getByRole('navigation', { name: 'Modo' }).getByRole('link', { name: 'Desvendar' }).click();
  await expect(notice(page)).toBeVisible();
  await page.goBack();
  await expectSameCard(page, at, n);
  expect(await readPosition(TITLE)).toBe(2);

  // O desfazer da resposta dada antes de sair continua valendo.
  await undo(page).click();
  await expect(counter(page, `${done}/4`)).toBeVisible();

  // Recarregado no texto, a posição continua intacta e a revisão remonta com o que falta.
  // O card desfeito volta revelado.
  const again = await numberOnCard(page);
  await open(page, id, again);
  // Recarrega sempre numa frase diferente da salva (a 2): a última.
  for (let at_ = again; at_ < 4; at_++) {
    // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem
    await next(page).click();
    await expectSentence(page, at_ + 1);
  }
  // Só com a URL já dizendo a frase: recarregar antes disso perde a origem (defeito à parte, também na main).
  await expect.poll(() => search(page).frase).toBe('4');
  await page.reload();
  await expectSentence(page, 4);
  await expect(notice(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await readPosition(TITLE)).toBe(2);
  await backTo(page).first().click();
  await expect(counter(page, `1/${4 - done + 1}`)).toBeVisible();
  await expect(show(page)).toBeVisible();

  // Por outro caminho, grava como antes.
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Começar a desvendar' }).click();
  await expectSentence(page, 2);
  await next(page).click();
  await expect.poll(() => readPosition(TITLE)).toBe(3);
});

test('estudo livre: volta ao mesmo card, com três cards na mesma ordem (C-11)', async ({ page }) => {
  await login(page);
  const id = await textWithCards(page, 3);
  await page.goto('/cards');
  const panel = page.getByRole('region', { name: 'Estudo livre' });
  await panel.getByRole('checkbox', { name: /Consulta/ }).check();
  await panel.getByRole('link', { name: 'Estudar 3 cards' }).click();
  const right = async () => {
    await reveal(page);
    await page.getByRole('button', { name: /Acertei$/ }).click();
    await expect(show(page)).toBeVisible();
  };
  await expect(counter(page, '1/3')).toBeVisible();
  const first = await numberOnCard(page);
  await right();
  await reveal(page);
  const second = await numberOnCard(page);
  await open(page, id, second);
  await checkAxeAndScroll(page, 'consulta vinda do estudo livre');
  await backTo(page, 'Voltar ao estudo livre').last().click();
  await expect(counter(page, '2/3')).toBeVisible();
  await expect(cardSentence(page)).toHaveText(`Frase ${second}.`);
  await expect(page.getByRole('button', { name: /Acertei$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desfazer “Acertei”' })).toBeVisible();
  await page.getByRole('button', { name: /Acertei$/ }).click();
  await expect(cardSentence(page)).toHaveText(`Frase ${6 - first - second}.`);
});

test('texto arquivado abre, frase movida é achada, e a apagada avisa e sai da sessão (C-09, C-12)', async ({
  page,
}) => {
  await login(page);
  const id = await textWithCards(page, 4);
  await addVariant(TITLE, 'Segunda');
  const [, other] = await variantIds(TITLE);
  await page.goto('/cards/revisar');
  const { n, at, done } = await revealOneInTheMiddle(page, 4);

  await patchText(TITLE, { archived: true });
  await moveSentenceToSecondVariant(TITLE, n - 1);
  await link(page).click();
  await expect(notice(page)).toBeVisible();
  await expect.poll(() => search(page).variante).toBe(other);
  await expect(sentenceText(page)).toHaveText(`Frase ${n}.`);
  await page.goBack();
  await expectSameCard(page, at, n);

  await removeSentenceAt(TITLE, 0);
  // Apaga a frase do card, agora na segunda variante.
  await moveSentenceToSecondVariant(TITLE, n - 1);
  await removeSentenceAt(TITLE, n - 1);
  await link(page).click();
  await expect(gone(page)).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/textos/${id}/desvendar`);
  await checkAxeAndScroll(page, 'frase apagada');
  await backTo(page).first().click();
  await expect(counter(page, `${done + 1}/3`)).toBeVisible();
  await expect(cardSentence(page)).not.toHaveText(`Frase ${n}.`);
  await expect(show(page)).toBeVisible();
});

test('card tirado durante a consulta não volta, e a sessão segue no próximo (C-12)', async ({ page }) => {
  await login(page);
  const id = await textWithCards(page, 4);
  await page.goto('/cards/revisar');
  const { n, done } = await revealOneInTheMiddle(page, 4);
  const before = (await readCardRows()).length;
  await open(page, id, n);
  await page.getByRole('button', { name: 'Nos cards' }).click();
  await expect.poll(async () => (await readCardRows()).length).toBeLessThan(before);
  await expect(page.getByRole('button', { name: 'Adicionar aos cards' })).toBeVisible();
  await backTo(page).first().click();
  await expect(counter(page, `${done + 1}/3`)).toBeVisible();
  await expect(cardSentence(page)).not.toHaveText(`Frase ${n}.`);
  await expect(show(page)).toBeVisible();
  await expect(undo(page)).toBeVisible();
});

test('sem rede, com o Desvendar já baixado: erro com volta e a sessão intacta (C-12)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(OFFLINE);
  await login(page);
  await textWithCards(page, 4);
  await page.goto('/cards/revisar');
  const { n, at } = await revealOneInTheMiddle(page, 4);
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await link(page).click();
  await expect(failure(page)).toBeVisible();
  await checkAxeAndScroll(page, 'consulta sem rede');
  await backTo(page).click();
  await expectSameCard(page, at, n);

  await link(page).click();
  await expect(failure(page)).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expectSentence(page, n);
  await expect(notice(page)).toBeVisible();
  await backTo(page).first().click();
  await expectSameCard(page, at, n);
});

test('sem rede, sem o Desvendar baixado: o erro aparece na própria sessão, que não se perde (C-12)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(OFFLINE);
  await login(page);
  const id = await textWithCards(page, 4);
  const chunk = '**/assets/textos._textId.desvendar-*.js';
  let blocked = 0;
  await page.route(chunk, (route) => {
    blocked += 1;
    return route.abort();
  });
  await page.goto('/cards/revisar');
  const { n, at } = await revealOneInTheMiddle(page, 4);
  await page.waitForLoadState('networkidle');
  expect(blocked).toBeGreaterThan(0);

  await context.setOffline(true);
  await link(page).click();
  await expect(failure(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/cards/revisar');
  await checkAxeAndScroll(page, 'sem o pedaço do Desvendar');
  await backTo(page).click();
  await expect(counter(page, at)).toBeVisible();
  await expect(cardSentence(page)).toHaveText(`Frase ${n}.`);
  await expect(undo(page)).toBeVisible();

  await link(page).click();
  await expect(failure(page)).toBeVisible();
  await context.setOffline(false);
  await page.unroute(chunk);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expectSentence(page, n);
  await expect(notice(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/textos/${id}/desvendar`);
  await backTo(page).first().click();
  await expectSameCard(page, at, n);
});

test('só com o teclado: desfazer, abrir no texto e voltar, com o foco no lugar e sem falha no axe (C-13)', async ({
  page,
}) => {
  await login(page);
  await textWithCards(page, 3);
  await page.goto('/cards/revisar');
  const answer = page.getByRole('region', { name: /^Tradução/ });
  const card = page.getByRole('heading', { name: /^Leitura ?, card \d de 3$/ });
  await expect(card).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('4');
  await expect(card).toBeFocused();
  await checkAxeAndScroll(page, 'depois de responder');

  await page.keyboard.press('z');
  await expect(answer).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Resposta desfeita.' })).toHaveCount(1);
  await checkAxeAndScroll(page, 'desfeito, com o link');
  const n = await numberOnCard(page);
  // O link vem logo depois da resposta: sem áudio, não há "Ouvir" no meio.
  await answer.focus();
  await page.keyboard.press('Tab');
  await expect(link(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expectSentence(page, n);
  const back = backTo(page).first();
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(answer).toBeFocused();
  await expect(cardSentence(page)).toHaveText(`Frase ${n}.`);

  for (let left = 3; left > 0; left--) {
    // biome-ignore-start lint/performance/noAwaitInLoops: cada tecla depende da tela que a anterior deixou
    await page.keyboard.press('4');
    if (left > 1) {
      await expect(card).toBeFocused();
      await page.keyboard.press('Space');
      await expect(answer).toBeFocused();
    }
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await checkAxeAndScroll(page, 'fim com desfazer');
  await page.keyboard.press('z');
  await expect(answer).toBeFocused();
});

// Segura a leitura do texto: a tela dos cards continua à mostra com o histórico já no Desvendar, onde cabe o segundo toque.
async function slowText(page: Page, textId: string) {
  await page.route('**/_serverFn/**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET' && request.url().includes(textId))
      await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
}

const TAPS = [
  ['dois toques seguidos', (page: Page) => link(page).dblclick()],
  [
    'dois toques com 200 ms',
    async (page: Page) => {
      await link(page).click();
      await page.waitForTimeout(200);
      await link(page).click();
    },
  ],
] as const;

for (const [how, tap] of TAPS) {
  for (const session of ['revisão', 'estudo livre'] as const) {
    test(`${how} no link (${session}): a volta mostra o mesmo card, com a contagem e o desfazer`, async ({ page }) => {
      const review = session === 'revisão';
      await login(page);
      const id = await textWithCards(page, 3);
      if (review) await page.goto('/cards/revisar');
      else {
        await page.goto('/cards');
        const panel = page.getByRole('region', { name: 'Estudo livre' });
        await panel.getByRole('checkbox', { name: /Consulta/ }).check();
        await panel.getByRole('link', { name: 'Estudar 3 cards' }).click();
      }
      const rating = review ? 'Fácil' : 'Acertei';
      await reveal(page);
      await page.getByRole('button', { name: new RegExp(`${rating}$`) }).click();
      await reveal(page);
      const n = await numberOnCard(page);
      await slowText(page, id);

      await tap(page);
      await expectSentence(page, n);
      // Uma volta só: o segundo toque não empilhou outra entrada.
      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(review ? '/cards/revisar' : '/cards/estudo-livre');
      await expect(counter(page, '2/3')).toBeVisible();
      await expect(cardSentence(page)).toHaveText(`Frase ${n}.`);
      await expect(link(page)).toBeVisible();
      await expect(page.getByRole('button', { name: `Desfazer “${rating}”` })).toBeVisible();
    });
  }
}
