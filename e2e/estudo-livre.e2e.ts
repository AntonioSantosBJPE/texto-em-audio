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
import { expect, test } from './support/fixtures';
import { addAllCards, checkAxeAndScroll, detailUrl, makeText } from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const panel = (page: Page) => page.getByRole('region', { name: 'Estudo livre' });
const position = (page: Page, n: number, total: number) =>
  page.getByRole('heading', { name: new RegExp(`card ${n} de ${total}$`) });
const right = (page: Page) => page.getByRole('button', { name: /Acertei$/ });

async function textWithCards(page: Page) {
  const { id } = await makeText(page, 'Livre', { sentences: 3 });
  await page.goto(detailUrl(id));
  await addAllCards(page, 3);
  await keepCards('reading');
}

async function answer(page: Page, n: number, total: number, key: '1' | '2') {
  await expect(position(page, n, total)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(right(page)).toBeVisible();
  await page.keyboard.press(key);
}

for (const width of [390, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`estudo livre por teclado, sem tocar no agendamento, ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      await page.clock.install();
      await login(page);
      await textWithCards(page);
      const before = await readCardRows();
      await page.goto('/cards');
      await expect(panel(page).getByRole('button', { name: 'Escolha um texto' })).toBeVisible();
      await checkAxeAndScroll(page, 'estudo livre sem texto marcado');
      await panel(page).getByRole('checkbox', { name: /Livre/ }).focus();
      await page.keyboard.press('Space');
      await checkAxeAndScroll(page, 'estudo livre marcado');
      await panel(page).getByRole('link', { name: 'Estudar 3 cards' }).focus();
      await page.keyboard.press('Enter');

      await expect(position(page, 1, 3)).toBeFocused();
      await checkAxeAndScroll(page, 'sessão livre antes de revelar');
      await page.keyboard.press('Shift');
      await page.clock.fastForward(40_000);
      await page.keyboard.press('Space');
      await expect(right(page)).toBeVisible();
      await checkAxeAndScroll(page, 'sessão livre revelada');
      await page.keyboard.press('1');
      await answer(page, 2, 4, '2');
      await answer(page, 3, 4, '2');
      await answer(page, 4, 4, '2');
      await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
      await expect(page.getByText('Estudo livre concluído')).toBeVisible();
      await expect(page.getByText('75%')).toBeVisible();
      await expect(page.getByText('errei 1')).toBeVisible();
      await checkAxeAndScroll(page, 'fim do estudo livre');

      await expect.poll(() => countCardReviews({ free: true })).toBe(4);
      expect(await countCardReviews()).toBe(4);
      expect(await readCardRows()).toEqual(before);
      await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
      await expect.poll(cardStudySeconds).toBeGreaterThanOrEqual(40);
      // A revisão de hoje segue inteira.
      await page.goto('/cards');
      await expect(page.getByRole('link', { name: 'Revisar 3 cards' })).toBeVisible();
    });
  }
}

// 500 é o teto do escopo (D5). Os números vão na URL da tela, mas não podem ir na da server function: o cabeçalho estoura.
test('estudo livre com 500 números carrega, também ao recarregar', async ({ page }) => {
  await login(page);
  await textWithCards(page);
  await page.goto('/cards');
  await panel(page).getByRole('checkbox', { name: /Livre/ }).check();
  await panel(page).getByRole('link', { name: 'Estudar 3 cards' }).click();
  await expect(position(page, 1, 3)).toBeVisible();
  const own = Number(new URL(page.url()).searchParams.get('textos'));
  // Os outros 499 são de seis dígitos, o pior que uma conta grande mandaria.
  const numbers = [own, ...Array.from({ length: 499 }, (_, index) => 100_000 + index)];
  await page.goto(`/cards/estudo-livre?textos=${numbers.join(',')}`);
  await expect(position(page, 1, 3)).toBeVisible();
  await page.reload();
  await expect(position(page, 1, 3)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('textos')?.split(',')).toHaveLength(500);
});

test('desfazer no estudo livre tira a resposta das contas sem tocar no agendamento (4.5 C-07)', async ({ page }) => {
  await login(page);
  await textWithCards(page);
  const before = await readCardRows();
  await page.goto('/cards');
  await panel(page).getByRole('checkbox', { name: /Livre/ }).check();
  await panel(page).getByRole('link', { name: 'Estudar 3 cards' }).click();
  await answer(page, 1, 3, '1');
  await expect(position(page, 2, 4)).toBeFocused();
  await expect.poll(() => countCardReviews({ free: true })).toBe(1);

  await page.getByRole('button', { name: 'Desfazer “Errei”' }).click();
  await expect(position(page, 1, 3)).toBeVisible();
  await expect(page.getByRole('region', { name: /^Tradução/ })).toBeFocused();
  await checkAxeAndScroll(page, 'estudo livre desfeito');
  await expect.poll(countCountedReviews).toBe(0);
  await page.keyboard.press('2');
  await answer(page, 2, 3, '2');
  await answer(page, 3, 3, '2');
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await expect(page.getByText('errei 0')).toBeVisible();
  await page.keyboard.press('z');
  await expect(position(page, 3, 3)).toBeVisible();
  await expect.poll(countCountedReviews).toBe(2);
  expect(await countCardReviews({ free: true })).toBe(4);
  expect(await readCardRows()).toEqual(before);
});
