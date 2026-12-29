import type { Page } from '@playwright/test';
import { login } from './support/auth';
import {
  cardStudySeconds,
  countCardReviews,
  countCountedReviews,
  keepCards,
  readCardRows,
  resetSettings,
  resetTexts,
} from './support/db';
import { expect, test, waitForHydration } from './support/fixtures';
import { boxes, buttonsUnder, fillQueueStorage, storageNotice } from './support/notice';
import { checkAxeAndScroll, detailUrl, makeText } from './support/study';
import { heard, TRACK_SOUND, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const CLIPS: [number, number][] = [
  [0, 600],
  [1800, 3300],
  [4200, 5700],
];

const show = (page: Page) => page.getByRole('button', { name: 'Mostrar resposta' });
const good = (page: Page) => page.getByRole('button', { name: /Bom$/ });
const counter = (page: Page, text: string) => page.getByText(new RegExp(`^${text} · \\d\\d:\\d\\d$`));
const sentence = (page: Page) => page.getByText(/^Frase \d\.$/);

async function answerByKeys(page: Page, rating: '1' | '4') {
  await expect(show(page)).toBeVisible();
  await page.keyboard.press('Space');
  await expect(good(page)).toBeVisible();
  await page.keyboard.press(rating);
}

async function textWithCards(page: Page) {
  const { id } = await makeText(page, 'Revisão', { sentences: 3, audio: true, timings: CLIPS });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Adicionar todas' }).click();
  await expect(page.getByRole('region', { name: 'Cards' })).toContainText('todas as 3 frases');
  return id;
}

test('revisar por teclado do início ao fim: "De novo" volta e o tempo é gravado (C-10, C-03, C-07)', async ({
  page,
}) => {
  await page.clock.install();
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards');
  await expect(page.getByRole('link', { name: 'Revisar 3 cards' })).toBeVisible();
  await checkAxeAndScroll(page, 'cards com revisão de hoje');
  await page.getByRole('link', { name: 'Revisar 3 cards' }).click();
  await expect(counter(page, '1/3')).toBeVisible();
  await checkAxeAndScroll(page, 'sessão antes de revelar');
  const leave = await page.getByRole('link', { name: 'Sair da sessão' }).boundingBox();
  expect(Math.min(leave?.width ?? 0, leave?.height ?? 0), 'alvo de sair da sessão').toBeGreaterThanOrEqual(44);
  const first = await sentence(page).textContent();

  // O relógio de estudo conta a partir da primeira interação.
  await page.keyboard.press('Shift');
  await page.clock.fastForward(40_000);
  await page.keyboard.press('Space');
  await expect(good(page)).toBeVisible();
  await checkAxeAndScroll(page, 'sessão revelada');
  await page.keyboard.press('1');
  await expect(counter(page, '2/4')).toBeVisible();
  await answerByKeys(page, '4');
  await answerByKeys(page, '4');
  await expect(counter(page, '4/4')).toBeVisible();
  await expect(sentence(page)).toHaveText(first ?? '');
  await answerByKeys(page, '4');

  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeVisible();
  await expect(page.getByText('de novo 1')).toBeVisible();
  await expect(counter(page, '4/4')).toBeVisible();
  await checkAxeAndScroll(page, 'fim da revisão');
  await expect.poll(countCardReviews).toBe(4);
  await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
  await expect.poll(cardStudySeconds).toBeGreaterThanOrEqual(40);
  await page.goto('/cards');
  await expect(page.getByText('Nada para revisar agora.')).toBeVisible();
  await checkAxeAndScroll(page, 'cards em dia');
});

test('sem rede responde, recarrega sem repetir o card e a resposta chega uma vez só (C-05)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource/);
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards/revisar');
  await expect(counter(page, '1/3')).toBeVisible();
  const first = await sentence(page).textContent();

  // O envio fica barrado mesmo depois de a rede voltar para a tela poder recarregar.
  await page.route('**/_serverFn/**', (route) =>
    route.request().postData()?.includes('previousReviewAt') ? route.abort() : route.continue(),
  );
  await context.setOffline(true);
  await answerByKeys(page, '4');
  await expect(page.getByText('Sem conexão. 1 resposta será enviada quando a rede voltar.')).toBeVisible();
  await checkAxeAndScroll(page, 'resposta esperando a rede');
  await context.setOffline(false);
  await page.reload();
  await expect(counter(page, '1/2')).toBeVisible();
  await expect(sentence(page)).not.toHaveText(first ?? '');
  expect(await countCardReviews()).toBe(0);

  await page.unroute('**/_serverFn/**');
  await page.reload();
  await expect.poll(countCardReviews).toBe(1);
  await page.reload();
  await expect(counter(page, '1/2')).toBeVisible();
  expect(await countCardReviews()).toBe(1);
});

test('a escuta toca só o trecho, repete com P, e o botão continua à mão se o navegador barrar (C-06)', async ({
  page,
}) => {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  await textWithCards(page);
  await keepCards('listening');
  await page.goto('/cards');
  await page.getByRole('link', { name: 'Revisar 3 cards' }).click();
  const listen = page.getByRole('button', { name: 'Ouvir frase' });
  await expect(listen).toBeVisible();
  await expect.poll(async () => (await heard(page)).plays.length).toBe(1);
  await expect.poll(async () => (await heard(page)).paused).toBe(true);
  const once = await heard(page);
  const clip = CLIPS.find(
    ([start, end]) => (once.plays[0] ?? -1) >= start / 1000 - 0.05 && once.at <= end / 1000 + 0.3,
  );
  expect(clip, `trecho tocado: ${once.plays[0]} a ${once.at}`).toBeDefined();
  await checkAxeAndScroll(page, 'escuta');

  await page.keyboard.press('p');
  await expect.poll(async () => (await heard(page)).plays.length).toBe(2);
  await expect.poll(async () => (await heard(page)).paused).toBe(true);
  expect(Math.abs(((await heard(page)).plays[1] ?? -1) - (once.plays[0] ?? 0))).toBeLessThan(0.1);

  await page.evaluate(() => {
    const original = HTMLMediaElement.prototype.play;
    (window as unknown as { __allow: () => void }).__allow = () => {
      HTMLMediaElement.prototype.play = original;
    };
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('barrado', 'NotAllowedError'));
  });
  await answerByKeys(page, '4');
  await expect(counter(page, '2/3')).toBeVisible();
  await expect(listen).toBeVisible();
  expect((await heard(page)).plays.length).toBe(2);
  await page.evaluate(() => (window as unknown as { __allow: () => void }).__allow());
  await listen.click();
  await expect.poll(async () => (await heard(page)).plays.length).toBe(3);
});

test('o foco segue a sessão pelo teclado, sem rolar a tela em 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards/revisar');
  const card = (n: number, total: number) =>
    page.getByRole('heading', { name: new RegExp(`^Leitura ?, card ${n} de ${total}$`) });
  const answer = page.getByRole('region', { name: /^Tradução/ });
  const scroll = () => page.evaluate(() => window.scrollY);
  await expect(card(1, 3)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(show(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(answer).toBeFocused();
  expect(await scroll()).toBe(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^Abrir no texto/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Ouvir', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /De novo$/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card(2, 4)).toBeFocused();
  expect(await scroll()).toBe(0);
  for (const n of [2, 3, 4]) {
    // biome-ignore-start lint/performance/noAwaitInLoops: cada tecla depende da tela que a anterior deixou
    await expect(card(n, 4)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(answer).toBeFocused();
    await page.keyboard.press('4');
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
});

test('tirar dos cards uma frase já revisada pede confirmação', async ({ page }) => {
  await login(page);
  const id = await textWithCards(page);
  await page.goto('/cards/revisar');
  await answerByKeys(page, '4');
  await answerByKeys(page, '4');
  await answerByKeys(page, '4');
  await expect.poll(countCardReviews).toBe(3);

  await page.goto(unravelUrl(id, 1));
  const inCards = page.getByRole('button', { name: 'Nos cards' });
  const dialog = page.getByRole('alertdialog', { name: 'Tirar dos cards?' });
  await inCards.click();
  await expect(dialog).toBeVisible();
  await checkAxeAndScroll(page, 'diálogo de tirar dos cards');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(inCards).toBeVisible();
  await inCards.click();
  await dialog.getByRole('button', { name: 'Tirar dos cards' }).click();
  await expect(page.getByRole('button', { name: 'Adicionar aos cards' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Adicionar aos cards' })).toBeVisible();
  expect(await countCardReviews()).toBe(3);
});

for (const width of [390, 320]) {
  test(`armazenamento cheio em ${width}×568: o aviso entra e sai sem mover o card nem as notas`, async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
    await page.setViewportSize({ width, height: 568 });
    await fillQueueStorage(page);
    await login(page);
    await textWithCards(page);
    await keepCards('reading');
    // Solta o envio por uma bandeira: tirar a rota com um envio em curso dá "já tratada".
    let holding = true;
    await page.route('**/_serverFn/**', (route) =>
      holding && route.request().postData()?.includes('previousReviewAt') ? route.abort() : route.continue(),
    );
    await page.goto('/cards/revisar');
    await answerByKeys(page, '4');
    await expect(counter(page, '2/3')).toBeVisible();
    const notice = storageNotice(page);
    const front = () => boxes([sentence(page), show(page)]);
    const before = await front();
    await expect(notice).toHaveCount(0);
    await expect(notice).toBeVisible();
    expect(await front()).toEqual(before);
    expect(await buttonsUnder(page, notice)).toEqual([]);

    await show(page).click();
    const grades = () =>
      boxes([
        sentence(page),
        ...[/De novo$/, /Difícil$/, /Bom$/, /Fácil$/].map((name) => page.getByRole('button', { name })),
      ]);
    const withNotice = await grades();
    await expect(notice).toBeInViewport({ ratio: 1 });
    expect(await buttonsUnder(page, notice)).toEqual([]);
    await page.screenshot({ path: `test-results/aviso-cards-${width}.png` });

    holding = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(notice).toHaveCount(0, { timeout: 40_000 });
    expect(await grades()).toEqual(withNotice);
  });
}

for (const width of [1280, 320]) {
  test(`armazenamento cheio no início de Cards em ${width} px: o aviso entra sem mover os botões`, async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
    await page.setViewportSize({ width, height: 568 });
    await fillQueueStorage(page);
    await login(page);
    await textWithCards(page);
    await keepCards('reading');
    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('previousReviewAt') ? route.abort() : route.continue(),
    );
    await page.goto('/cards/revisar');
    await answerByKeys(page, '4');
    // Volta ao início dentro do app: a resposta só existe na memória desta aba.
    await page
      .getByRole('link', { name: /Sair|Voltar/ })
      .first()
      .click();
    const review = page.getByRole('link', { name: 'Revisar 2 cards' });
    await expect(review).toBeVisible();
    await expect(page.locator('section[aria-label="Números"]')).toBeVisible();
    const notice = storageNotice(page);
    await expect(notice).toHaveCount(0);
    const buttons = () => boxes([review, page.getByRole('heading', { level: 1, name: 'Cards' })]);
    const before = await buttons();
    await expect(notice).toBeVisible();
    expect(await buttons()).toEqual(before);
    expect(await buttonsUnder(page, notice)).toEqual([]);
  });
}

const undoButton = (page: Page, rating: string) => page.getByRole('button', { name: `Desfazer “${rating}”` });
const revealedAnswer = (page: Page) => page.getByRole('region', { name: /^Tradução/ });
// O que ainda espera envio neste aparelho.
const waiting = (page: Page) =>
  page.evaluate(() =>
    Object.entries(localStorage)
      .filter(([key]) => key.startsWith('tea.review-queue.v2.'))
      .flatMap(([, value]) => JSON.parse(value as string) as unknown[]),
  );

test('desfazer sem rede volta o card revelado, e só a nova nota vale quando a rede volta (4.5 C-04, C-06)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|Failed to fetch/);
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards/revisar');
  await expect(counter(page, '1/3')).toBeVisible();
  const first = await sentence(page).textContent();

  await context.setOffline(true);
  await answerByKeys(page, '1');
  await expect(counter(page, '2/4')).toBeVisible();
  await page.keyboard.press('z');
  await expect(counter(page, '1/3')).toBeVisible();
  await expect(sentence(page)).toHaveText(first ?? '');
  await expect(revealedAnswer(page)).toBeFocused();
  await expect(page.getByText('Resposta desfeita.')).toBeAttached();
  await expect(undoButton(page, 'De novo')).toHaveCount(0);
  await expect(page.getByText(/respostas? ser/)).toHaveCount(0);
  await checkAxeAndScroll(page, 'card desfeito');

  // "Fácil": o card novo não volta nesta sessão.
  await page.keyboard.press('4');
  await expect(counter(page, '2/3')).toBeVisible();
  await expect(undoButton(page, 'Fácil')).toBeVisible();
  await expect(page.getByText('Sem conexão. 1 resposta será enviada quando a rede voltar.')).toBeVisible();
  await checkAxeAndScroll(page, 'desfazer com resposta esperando a rede');
  expect(await countCardReviews()).toBe(0);

  await context.setOffline(false);
  await expect.poll(async () => (await waiting(page)).length, { timeout: 40_000 }).toBe(0);
  expect(await countCountedReviews()).toBe(1);
  expect(await countCardReviews()).toBe(2);
  await page.reload();
  await expect(counter(page, '1/2')).toBeVisible();
  await expect(sentence(page)).not.toHaveText(first ?? '');
});

test('na tela de fim o desfazer volta ao último card e desfaz no servidor (4.5 C-06)', async ({ page }) => {
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards/revisar');
  await answerByKeys(page, '4');
  await answerByKeys(page, '4');
  await answerByKeys(page, '4');
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await expect.poll(countCountedReviews).toBe(3);
  await checkAxeAndScroll(page, 'fim com desfazer');

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Voltar para Hoje' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(undoButton(page, 'Fácil')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(counter(page, '3/3')).toBeVisible();
  await expect(revealedAnswer(page)).toBeFocused();
  await expect.poll(countCountedReviews).toBe(2);
  await page.keyboard.press('4');
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await expect.poll(countCountedReviews).toBe(3);
});

test('card respondido depois em outro aparelho: desfazer não muda nada (4.5 C-05)', async ({ page, browser }) => {
  await login(page);
  await textWithCards(page);
  await keepCards('reading');
  await page.goto('/cards/revisar');
  await expect(counter(page, '1/3')).toBeVisible();
  const first = (await sentence(page).textContent()) ?? '';
  await answerByKeys(page, '1');
  await expect.poll(countCountedReviews).toBe(1);

  const other = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': '10.45.0.1' } });
  let answeredAgain = false;
  try {
    const second = await other.newPage();
    await login(second);
    await second.goto('/cards/revisar');
    await waitForHydration(second);
    // O que está em passo de aprendizado vem depois dos novos: responde até chegar nele.
    for (let at = 0; at < 3; at += 1) {
      // biome-ignore-start lint/performance/noAwaitInLoops: cada resposta leva ao card seguinte
      await expect(show(second)).toBeVisible();
      const current = await sentence(second).textContent();
      await answerByKeys(second, '4');
      await expect.poll(countCountedReviews).toBe(2 + at);
      answeredAgain = current === first;
      if (answeredAgain) break;
      // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
    }
  } finally {
    await other.close();
  }
  expect(answeredAgain).toBe(true);
  const cards = await readCardRows();
  const counted = await countCountedReviews();

  await undoButton(page, 'De novo').click();
  await expect(revealedAnswer(page)).toBeVisible();
  await expect.poll(async () => (await waiting(page)).length).toBe(0);
  expect(await countCountedReviews()).toBe(counted);
  expect(await readCardRows()).toEqual(cards);
});
