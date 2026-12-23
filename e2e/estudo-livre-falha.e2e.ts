import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countCardReviews, keepCards, readCardRows, resetSettings, resetTexts } from './support/db';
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

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const panel = (page: Page) => page.getByRole('region', { name: 'Estudo livre' });
const study = (page: Page) => panel(page).getByRole('link', { name: 'Estudar 2 cards' });
const failure = (page: Page) => page.getByText('Não foi possível carregar os cards.');
const position = (page: Page, n: number) => page.getByRole('heading', { name: new RegExp(`card ${n} de 2$`) });

async function textWithCards(page: Page) {
  const { id } = await makeText(page, 'Livre', { sentences: 2 });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Adicionar todas' }).click();
  await expect(page.getByRole('region', { name: 'Cards' })).toContainText('2 frases');
  await keepCards('reading');
}

async function mark(page: Page) {
  await panel(page).getByRole('checkbox', { name: /Livre/ }).check();
}

test('sem rede: abrir falha no lugar e recupera; responder guarda e entrega uma vez só', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await textWithCards(page);
  const before = await readCardRows();
  await page.goto('/cards');
  await mark(page);
  await expect(study(page)).toBeVisible();
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await study(page).click();
  await expect(failure(page)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sair da sessão' })).toBeVisible();
  await checkAxeAndScroll(page, 'estudo livre sem rede');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(position(page, 1)).toBeFocused();

  await context.setOffline(true);
  for (const n of [1, 2]) {
    // biome-ignore-start lint/performance/noAwaitInLoops: cada tecla depende da tela que a anterior deixou
    await expect(position(page, n)).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /Acertei$/ })).toBeVisible();
    await page.keyboard.press('2');
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  await expect(page.getByRole('heading', { name: '2 cards revisados' })).toBeVisible();
  await expect(page.getByText('Sem conexão. 2 respostas serão enviadas quando a rede voltar.')).toBeVisible();
  await checkAxeAndScroll(page, 'fim do estudo livre sem rede');
  expect(await countCardReviews({ free: true })).toBe(0);

  await context.setOffline(false);
  await expect.poll(() => countCardReviews({ free: true })).toBe(2);
  await page.reload();
  await expect.poll(() => countCardReviews({ free: true })).toBe(2);
  expect(await readCardRows()).toEqual(before);
});
