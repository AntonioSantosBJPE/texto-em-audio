import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { keepCards, resetSettings, resetTexts, setNewCardsPerDay } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll, detailUrl, makeText } from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function textWithCards(page: Page, title: string, sentences: number, tag: string) {
  const { id } = await makeText(page, title, { sentences, tag });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Adicionar todas' }).click();
  await expect(page.getByRole('region', { name: 'Cards' })).toContainText(`${sentences} frases ·`);
}

async function twoTexts(page: Page, second = 2) {
  await textWithCards(page, 'Primeiro', 3, 'música');
  await textWithCards(page, 'Segundo', second, 'aula');
  await keepCards('reading');
}

const review = (page: Page, count: string) => page.getByRole('link', { name: `Revisar ${count}` });
const chip = (page: Page, name: string) => page.getByRole('group', { name: 'Escopo' }).getByRole('button', { name });
const position = (page: Page, n: number, total: number) =>
  page.getByRole('heading', { name: new RegExp(`card ${n} de ${total}$`) });
const scopeOf = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const menu = (page: Page) => page.getByRole('link', { name: 'Cards', exact: true }).first();

test('o escopo por tag sobrevive a recarregar e voltar, e o menu volta a Todos (C-01, C-02)', async ({ page }) => {
  await login(page);
  await twoTexts(page);
  await page.goto('/cards');
  await expect(review(page, '5 cards')).toBeVisible();
  await chip(page, '#aula').click();
  await expect(review(page, '2 cards')).toBeVisible();
  expect(scopeOf(page)).toEqual({ tag: 'aula' });
  await page.reload();
  await expect(review(page, '2 cards')).toBeVisible();
  await expect(chip(page, '#aula')).toHaveAttribute('aria-pressed', 'true');
  await checkAxeAndScroll(page, 'cards no escopo de uma tag');

  await review(page, '2 cards').click();
  await expect(position(page, 1, 2)).toBeVisible();
  await page.reload();
  await expect(position(page, 1, 2)).toBeVisible();
  await page.getByRole('link', { name: 'Sair da sessão' }).click();
  await expect(review(page, '2 cards')).toBeVisible();
  expect(scopeOf(page)).toEqual({ tag: 'aula' });
  await page.goBack();
  await expect(position(page, 1, 2)).toBeVisible();
  await page.goBack();
  await expect(review(page, '2 cards')).toBeVisible();

  await chip(page, '#música').click();
  await expect(review(page, '3 cards')).toBeVisible();
  await page.reload();
  await expect(review(page, '3 cards')).toBeVisible();
  await menu(page).click();
  await expect(review(page, '5 cards')).toBeVisible();
  expect(scopeOf(page)).toEqual({});

  // A tag escrita à mão, com "#" e acento, é a mesma.
  await page.goto('/cards?tag=%23M%C3%BAsica');
  await expect(review(page, '3 cards')).toBeVisible();
  await expect.poll(() => scopeOf(page)).toEqual({ tag: 'música' });

  for (const gone of ['tag=sumiu', 'textos=999']) {
    // biome-ignore lint/performance/noAwaitInLoops: um endereço de cada vez
    await page.goto(`/cards?${gone}`);
    await expect(review(page, '5 cards')).toBeVisible();
    await expect.poll(() => scopeOf(page)).toEqual({});
  }
});

test('escolher textos pelo teclado, e um limite só para o dia em qualquer escopo (C-01, C-09)', async ({ page }) => {
  await login(page);
  await twoTexts(page, 5);
  await setNewCardsPerDay(5);
  await page.goto('/cards');
  await expect(review(page, '5 cards')).toBeVisible();
  await expect(page.getByText('3 novos ficam para amanhã')).toBeVisible();

  await chip(page, 'Escolher textos').focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Escolher textos' });
  const second = dialog.getByRole('checkbox', { name: /Segundo/ });
  await expect(second).toBeVisible();
  await checkAxeAndScroll(page, 'escolher textos');
  await second.focus();
  await page.keyboard.press('Space');
  await dialog.getByRole('button', { name: 'Usar 1 texto' }).focus();
  await page.keyboard.press('Enter');
  await expect(chip(page, '1 texto')).toBeFocused();
  await expect(review(page, '5 cards')).toBeVisible();
  expect(scopeOf(page)).toEqual({ textos: '2' });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(chip(page, '1 texto')).toBeFocused();

  await review(page, '5 cards').click();
  for (const n of [1, 2, 3, 4, 5]) {
    // biome-ignore-start lint/performance/noAwaitInLoops: cada tecla depende da tela que a anterior deixou
    await expect(position(page, n, 5)).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /Fácil$/ })).toBeVisible();
    await page.keyboard.press('4');
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  await expect(page.getByRole('heading', { name: '5 cards revisados' })).toBeVisible();
  await page.getByRole('link', { name: 'Sair da sessão' }).click();
  // Gasto o limite no escopo, "Todos" também não tem mais.
  await expect(page.getByText('Limite de hoje alcançado.')).toBeVisible();
  await expect(page.getByText('3 cards ficam para amanhã.', { exact: false })).toBeVisible();
  await checkAxeAndScroll(page, 'limite alcançado');
  await page.getByRole('link', { name: 'Abrir Ajustes' }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
});

test('sem rede, trocar o escopo e abrir os diálogos funciona, e a sessão falha no lugar (C-09)', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|Failed to fetch/);
  await login(page);
  await twoTexts(page);
  await page.goto('/cards');
  await expect(review(page, '5 cards')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await chip(page, '#música').click();
  await expect(review(page, '3 cards')).toBeVisible();
  await chip(page, 'Escolher textos').click();
  const dialog = page.getByRole('dialog', { name: 'Escolher textos' });
  await dialog.getByRole('checkbox', { name: /Segundo/ }).check();
  await dialog.getByRole('button', { name: 'Usar 1 texto' }).click();
  // Abrir a sessão pede o baralho: sem rede, a falha aparece no lugar, e tentar de novo mantém o escopo.
  await review(page, '2 cards').click();
  await expect(page.getByText('Não foi possível carregar os cards.')).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(position(page, 1, 2)).toBeVisible();
});

test('mudar o limite ou um tipo e sair pelo menu já vale em Cards e na sessão (C-03)', async ({ page }) => {
  await login(page);
  await textWithCards(page, 'Primeiro', 12, 'música');
  await keepCards('reading');
  await setNewCardsPerDay(10);
  // A gravação dos ajustes demora: a tela de Cards não pode ler antes dela.
  await page.route('**/_serverFn/**', async (route) => {
    if (/newCardsPerDay|readingCards/.test(route.request().postData() ?? '')) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    await route.continue();
  });
  const link = (name: string) => page.getByRole('link', { name, exact: true }).first();
  const reading = page.getByRole('switch', { name: 'Leitura' });

  await page.goto('/ajustes');
  await page.getByRole('group', { name: 'Novos por dia' }).getByRole('button', { name: 'Menos' }).click();
  await link('Cards').click();
  await expect(review(page, '5 cards')).toBeVisible();

  await link('Ajustes').click();
  await reading.click();
  await link('Cards').click();
  await expect(page.getByText('Nada para revisar agora.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Revisar/ })).toHaveCount(0);

  // De volta pelo "voltar" do navegador, sem recarregar.
  await link('Ajustes').click();
  await reading.click();
  await page.goBack();
  await expect(review(page, '5 cards')).toBeVisible();
  await review(page, '5 cards').click();
  await expect(position(page, 1, 5)).toBeVisible();
});
