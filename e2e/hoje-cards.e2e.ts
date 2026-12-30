import type { Locator, Page } from '@playwright/test';
import { login } from './support/auth';
import { countCardReviews, keepCards, makeCardsDue, markAllStampsSeen, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, makeText } from './support/study';
import { makeTodayTexts } from './support/today';
import { sentenceText } from './support/unravel';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
  // Responder o primeiro card dá um carimbo; a janela dele cobriria a Hoje.
  await markAllStampsSeen();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const section = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const due = (page: Page) => section(page, 'Revisar cards');
const counter = (page: Page, text: string) => page.getByText(new RegExp(`^${text} · \\d\\d:\\d\\d$`));
const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('elemento sem caixa na tela');
  return found;
};

async function addCards(page: Page, title: string, sentences: number) {
  const { id } = await makeText(page, title, { sentences });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Adicionar todas' }).click();
  // Sem áudio os cards de Escuta esperam; o texto de antes ("0 de 3 frases") não casa.
  await expect(page.getByRole('region', { name: 'Cards' })).toContainText(`Cards${sentences} frases`);
}

// Três cards de revisão e um novo, só de Leitura.
async function seedCards(page: Page) {
  await login(page);
  await addCards(page, 'Cards Revisão', 3);
  await makeCardsDue();
  await addCards(page, 'Cards Novo', 2);
  await keepCards('reading');
}

// "De novo" não entra aqui: "Fácil" tira o card do dia, novo ou revisão.
async function answerAll(page: Page, total: number) {
  for (let at = 1; at <= total; at += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: um card por vez
    await expect(counter(page, `${at}/${total}`)).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /Fácil$/ })).toBeVisible();
    await page.keyboard.press('4');
  }
}

test('C-01 e C-02: o número da Hoje é o da aba Cards; revisar e voltar tira a seção sem recarregar', async ({
  page,
}) => {
  await seedCards(page);
  await page.goto('/cards');
  await expect(page.getByRole('link', { name: 'Revisar 5 cards' })).toBeVisible();
  await page.goto('/');
  await expect(due(page)).toContainText('5cards para hoje2 novos · 3 revisões');
  await page.evaluate(() => Object.assign(window, { __semRecarga: true }));

  await due(page).getByRole('link', { name: 'Revisar' }).click();
  await expect(page).toHaveURL(/\/cards\/revisar$/);
  await answerAll(page, 5);
  await expect(page.getByRole('heading', { name: '5 cards revisados' })).toBeVisible();
  await expect.poll(countCardReviews).toBe(5);
  await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
  await expect(due(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __semRecarga?: boolean }).__semRecarga)).toBe(true);
});

test('D10: voltar antes de as respostas chegarem mostra o número antigo, que se corrige sozinho', async ({ page }) => {
  await seedCards(page);
  await page.goto('/cards/revisar');
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Só os envios (POST) ficam presos: as leituras seguem.
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() === 'POST') await gate;
    await route.continue().catch(() => undefined);
  });
  await answerAll(page, 5);
  await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
  await expect(due(page)).toContainText('5cards para hoje');
  expect(await countCardReviews()).toBe(0);
  release();
  await expect(due(page)).toHaveCount(0);
  await expect.poll(countCardReviews).toBe(5);
});

test('C-04: o texto recém-cadastrado aparece em "Começar"; estudado, vira "Continuar" e o seguinte aparece', async ({
  page,
}) => {
  await page.clock.install();
  await login(page);
  await makeTodayTexts(page, [
    { title: 'Novo Estudado', phase: 'practicing', listens: 1, minutesAgo: 30 },
    { title: 'Novo Antigo' },
    { title: 'Novo Meio' },
    { title: 'Novo Recente' },
  ]);
  await page.goto('/');
  const fresh = section(page, 'Começar');
  await expect(fresh.getByRole('heading', { level: 3 })).toHaveText(['Novo Recente']);
  await expect(fresh).toContainText('2 frases');
  await expect(section(page, 'Continuar')).toContainText('Novo Estudado');

  await fresh.getByRole('link', { name: 'Desvendar Novo Recente' }).click();
  await expect(page).toHaveURL(/\/desvendar/);
  await expect(sentenceText(page)).toHaveText('One.');
  await page.mouse.click(5, 5);
  // 40 s de estudo sem disparar a batida: a sessão sai ao deixar a tela.
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(now + 40_000);
  await page.goBack();

  await expect(section(page, 'Continuar').getByRole('heading', { level: 3 })).toHaveText('Novo Recente');
  await expect(fresh.getByRole('heading', { level: 3 })).toHaveText(['Novo Meio']);
});

test('D8 e D9: a ordem no celular, com o título de "Outros", e as duas colunas no computador', async ({ page }) => {
  await seedCards(page);
  await makeTodayTexts(page, [
    { title: 'Ordem Destaque', phase: 'practicing', listens: 1, minutesAgo: 2 },
    { title: 'Ordem Outro', phase: 'practicing', listens: 1, minutesAgo: 20 },
  ]);
  await page.goto('/');
  const headings = () => ({
    focus: page.getByRole('heading', { level: 2, name: 'Continuar' }),
    due: page.getByRole('heading', { level: 2, name: 'Revisar cards' }),
    fresh: page.getByRole('heading', { level: 2, name: 'Começar' }),
    others: page.getByRole('heading', { level: 2, name: 'Outros em andamento' }),
  });
  await expect(headings().fresh).toBeVisible();
  const desktop = headings();
  expect((await box(desktop.due)).x).toBeCloseTo((await box(desktop.focus)).x, 0);
  expect((await box(desktop.fresh)).x).toBeGreaterThan((await box(desktop.focus)).x + 300);
  expect((await box(desktop.others)).x).toBeCloseTo((await box(desktop.fresh)).x, 0);
  expect((await box(desktop.others)).y).toBeGreaterThan((await box(desktop.fresh)).y);
  expect((await box(desktop.fresh)).y).toBeCloseTo((await box(desktop.focus)).y, 0);
  expect((await box(desktop.due)).y).toBeGreaterThan((await box(desktop.focus)).y);

  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = headings();
  const tops = [
    (await box(narrow.focus)).y,
    (await box(narrow.due)).y,
    (await box(narrow.fresh)).y,
    (await box(narrow.others)).y,
  ];
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  // Título visível, não só para leitor de tela.
  expect((await box(narrow.others)).height).toBeGreaterThan(5);
});
