import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countCardReviews, keepCards, makeCardsDue, matureOneCard } from './support/db';
import { expect, test } from './support/fixtures';
import {
  block,
  blocksLoaded,
  lastKnownPoint,
  openProgress,
  periodButton,
  resetHistory,
  seedBlocksHistory,
  tagChip,
  tile,
} from './support/progress';
import { addAllCards, detailUrl, makeText } from './support/study';

test.setTimeout(60_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const sidebarLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name });
const goTo = async (page: Page, name: 'Palavras' | 'Cards' | 'Progresso') => {
  await sidebarLink(page, name).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
};
const cardStats = (page: Page) => page.getByRole('list', { name: 'Resumo dos cards' }).getByRole('listitem');
const topLinks = (page: Page) => block(page, 'Textos mais ouvidos').getByRole('link');
const known = (page: Page, count: number) =>
  expect(tile(page, 'Palavras conhecidas').getByText(String(count), { exact: true })).toBeVisible();

async function answer(page: Page, n: number, total: number, key: '1' | '2' | '4') {
  await expect(page.getByRole('heading', { name: new RegExp(`card ${n} de ${total}$`) })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /(Fácil|Acertei)$/ })).toBeVisible();
  await page.keyboard.press(key);
}

async function textWithCards(page: Page) {
  await login(page);
  const { id } = await makeText(page, 'Blocos', { sentences: 3, tag: 'curso' });
  await page.goto(detailUrl(id));
  await addAllCards(page, 3);
  await keepCards('reading');
}

test('o último ponto da curva, o número do topo e a tela Palavras dizem o mesmo', async ({ page }) => {
  await seedBlocksHistory();
  await openProgress(page);
  await blocksLoaded(page);
  await known(page, 3);
  await expect(tile(page, 'Palavras conhecidas')).toContainText('+2 no período');
  await expect(lastKnownPoint(page)).toContainText('3 palavras conhecidas');
  await goTo(page, 'Palavras');
  await expect(page.getByRole('listitem').filter({ hasText: /^3 conhecidas$/ })).toBeVisible();
});

test('marcar uma palavra e abrir o Progresso mostra o número novo', async ({ page }) => {
  await seedBlocksHistory();
  await openProgress(page);
  await known(page, 3);
  await goTo(page, 'Palavras');
  await page.locator('#word-row-delta').click();
  await expect(page.getByRole('heading', { name: 'delta', exact: true })).toBeVisible();
  await page.keyboard.press('3');
  await expect(page.getByText('salvo', { exact: true })).toBeVisible();
  await goTo(page, 'Progresso');
  await known(page, 4);
  await blocksLoaded(page);
  await expect(lastKnownPoint(page)).toContainText('4 palavras conhecidas');
});

test('acerto e maduros são os do resumo da tela Cards, no Geral e com a tag', async ({ page }) => {
  await textWithCards(page);
  await makeCardsDue();
  await page.goto('/cards');
  await page.getByRole('link', { name: 'Revisar 3 cards' }).click();
  await answer(page, 1, 3, '1');
  await answer(page, 2, 4, '4');
  await answer(page, 3, 4, '4');
  await answer(page, 4, 4, '4');
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await expect.poll(() => countCardReviews()).toBe(4);
  await matureOneCard();

  await page.goto('/cards');
  const summary = (label: string) => page.getByRole('listitem').filter({ hasText: label });
  await expect(summary('acerto 30d')).toContainText('67%');
  await expect(summary('maduro')).toContainText('1');
  await goTo(page, 'Progresso');
  await blocksLoaded(page);
  await expect(cardStats(page)).toHaveText([/^67%\s*de acerto no período$/, /^1 \/ 3\s*cards maduros hoje$/]);
  await tagChip(page, '#curso').click();
  await expect(page.getByRole('region', { name: 'Tag curso' })).toBeVisible();
  await expect(cardStats(page)).toHaveText([/^67%/, /^1 \/ 3/]);
});

test('os mais ouvidos mudam com o período', async ({ page }) => {
  await seedBlocksHistory();
  await openProgress(page);
  await blocksLoaded(page);
  await expect(topLinks(page)).toHaveText([/Prog Alfa.*2 escutas/, /Prog Gama.*1 escuta/]);
  await periodButton(page, '7d').click();
  await expect(topLinks(page)).toHaveText([/Prog Alfa.*2 escutas/]);
  await periodButton(page, '90d').click();
  await expect(topLinks(page)).toHaveText([/Prog Beta.*3 escutas/, /Prog Alfa/, /Prog Gama/]);
  await topLinks(page).first().click();
  await expect(page.getByRole('heading', { name: 'Prog Beta' })).toBeVisible();
});

test('com a tag, os três blocos são dos textos dela', async ({ page }) => {
  await seedBlocksHistory();
  await openProgress(page);
  await blocksLoaded(page);
  await expect(cardStats(page)).toHaveText([/^50%/, /^1 \/ 2/]);
  await tagChip(page, '#curso').click();
  await known(page, 2);
  await expect(lastKnownPoint(page)).toContainText('2 palavras conhecidas');
  await expect(cardStats(page)).toHaveText([/^100%/, /^1 \/ 1/]);
  await expect(topLinks(page)).toHaveText([/Prog Alfa/]);
});

test('só com estudo livre: a tela abre e cada bloco diz o que falta', async ({ page }) => {
  await textWithCards(page);
  await page.goto('/cards');
  const panel = page.getByRole('region', { name: 'Estudo livre' });
  await panel.getByRole('checkbox', { name: /Blocos/ }).check();
  await panel.getByRole('link', { name: 'Estudar 3 cards' }).click();
  await answer(page, 1, 3, '2');
  await answer(page, 2, 3, '2');
  await answer(page, 3, 3, '2');
  await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();
  await expect.poll(() => countCardReviews({ free: true })).toBe(3);

  await page.goto('/progresso');
  await blocksLoaded(page);
  await expect(block(page, 'Cards')).toContainText('Nenhuma resposta neste período.');
  await expect(cardStats(page)).toHaveText([/^—/, /^0 \/ 3/]);
  await expect(block(page, 'Palavras conhecidas')).toContainText('Nenhuma palavra marcada ainda.');
  await expect(block(page, 'Textos mais ouvidos')).toContainText('Nenhum áudio ouvido neste período.');
});
