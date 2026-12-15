import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { addListens, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll, smallTouchTargets } from './support/study';
import { createText } from './support/texts';

test.beforeEach(resetTexts);
test.afterEach(resetTexts);
test.beforeEach(resetSettings);

const card = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
const titles = (page: Page) => page.getByRole('listitem').getByRole('heading').allTextContents();
const sortButton = (page: Page) => page.getByRole('button', { name: /^Ordenar/ });

// Os filtros de fase (32 px) são da 1.6, fora desta entrega; ficam fora da medição.
const ownTargets = async (page: Page) =>
  (await smallTouchTargets(page)).filter((t) => !/^(Todos|Novo|Desvendando|Praticando|Dominando|Concluído) \d/.test(t));

// Criados nesta ordem: em "Recentes" saem Nunca ouvido, Ouvido ontem, Ouvido agora, Sem escuta antigo (o mais novo primeiro).
async function build(page: Page) {
  await login(page);
  await createText(page, 'Sem escuta antigo');
  await createText(page, 'Ouvido ontem');
  await createText(page, 'Ouvido agora');
  await createText(page, 'Nunca ouvido');
  await addListens('Ouvido ontem', 23, 60 * 24);
  await addListens('Ouvido agora', 1, 2);
}

test.describe('C-13 e C-14: escutas na lista', () => {
  test('o cartão diz quantas escutas, no singular com uma, e nada quando não há', async ({ page }) => {
    await build(page);
    await page.goto('/textos');
    await expect(card(page, 'Ouvido ontem')).toContainText('23 escutas');
    await expect(card(page, 'Ouvido agora')).toContainText('1 escuta');
    await expect(card(page, 'Ouvido agora')).not.toContainText('1 escutas');
    await expect(card(page, 'Nunca ouvido')).not.toContainText('escuta');
    await expect(card(page, 'Nunca ouvido')).not.toContainText(/\b0\b/);
  });

  test('"Estudados recentemente" ordena pela última escuta, deixa os sem escuta no fim e fica na URL', async ({
    page,
  }) => {
    await build(page);
    await page.goto('/textos');
    expect(await titles(page)).toEqual(['Nunca ouvido', 'Ouvido agora', 'Ouvido ontem', 'Sem escuta antigo']);

    await sortButton(page).click();
    await page.getByRole('menuitemradio', { name: 'Estudados recentemente' }).click();
    await expect(page).toHaveURL(/\/textos\?ordem=estudados$/);
    await expect(sortButton(page)).toHaveAccessibleName('Ordenar: Estudados recentemente');
    // Os com escuta primeiro, o mais recente na frente; os outros, na ordem de Recentes.
    expect(await titles(page)).toEqual(['Ouvido agora', 'Ouvido ontem', 'Nunca ouvido', 'Sem escuta antigo']);

    // A URL abre já ordenada (inclusive no HTML do servidor) e voltar à lista com o Detalhe no meio mantém a ordem.
    await page.reload();
    expect(await titles(page)).toEqual(['Ouvido agora', 'Ouvido ontem', 'Nunca ouvido', 'Sem escuta antigo']);
    await page.getByRole('link', { name: 'Ouvido ontem' }).click();
    await expect(page.getByRole('heading', { name: 'Ouvido ontem', level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\?ordem=estudados$/);
    await expect(card(page, 'Ouvido agora')).toBeVisible();
    expect(await titles(page)).toEqual(['Ouvido agora', 'Ouvido ontem', 'Nunca ouvido', 'Sem escuta antigo']);

    // Escuta nova no texto de baixo muda a ordem na próxima carga da lista.
    await addListens('Nunca ouvido', 1, 0);
    await page.reload();
    expect((await titles(page))[0]).toBe('Nunca ouvido');
  });

  test('axe claro e escuro, sem rolagem horizontal e toque de 44 px, com o menu aberto e "Apagar" desligado', async ({
    page,
  }) => {
    await build(page);
    await page.goto('/textos?ordem=estudados');
    await expect(card(page, 'Ouvido agora')).toBeVisible();
    await checkAxeAndScroll(page, 'lista com escutas');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await ownTargets(page)).toEqual([]);
    await page.getByRole('button', { name: 'Ações do texto Ouvido agora' }).click();
    const apagar = page.getByRole('menuitem', { name: 'Apagar' });
    await expect(apagar).toHaveAttribute('aria-disabled', 'true');
    expect(await ownTargets(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
  });
});
