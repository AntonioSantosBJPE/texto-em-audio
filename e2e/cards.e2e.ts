import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll, detailUrl, makeText } from './support/study';
import { next, previous, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Com áudio e marcas em todas, nenhuma frase fica esperando e a linha diz "todas".
const READY: { audio: boolean; timings: [number, number][] } = {
  audio: true,
  timings: [
    [0, 1200],
    [1800, 3600],
    [4200, 5700],
  ],
};

const add = (page: Page) => page.getByRole('button', { name: 'Adicionar aos cards' });
const inCards = (page: Page) => page.getByRole('button', { name: 'Nos cards' });
const row = (page: Page) => page.getByRole('region', { name: 'Cards' });
const addAll = (page: Page) => page.getByRole('button', { name: 'Adicionar todas' });
const warning = (page: Page) => page.getByRole('alertdialog', { name: 'Salvar e tirar cards?' });

test('adicionar no Desvendar, recarregar e continuar; adicionar todas no Detalhe; tirar', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Com cards', READY);
  await page.goto(unravelUrl(id));
  await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
  await add(page).click();
  await expect(inCards(page)).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(inCards(page)).toBeVisible();
  await next(page).click();
  await expect(add(page)).toBeVisible();
  await previous(page).click();
  await checkAxeAndScroll(page, 'desvendar nos cards');

  await page.goto(detailUrl(id));
  await expect(row(page)).toContainText('1 de 3 frases');
  await checkAxeAndScroll(page, 'detalhe, parte nos cards');
  await addAll(page).click();
  await expect(row(page)).toContainText('todas as 3 frases');
  await expect(addAll(page)).toHaveCount(0);
  await page.reload();
  await expect(row(page)).toContainText('todas as 3 frases');
  await checkAxeAndScroll(page, 'detalhe, todas nos cards');

  await page.goto(unravelUrl(id));
  await inCards(page).click();
  await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(add(page)).toBeVisible();
  await page.goto(detailUrl(id));
  await expect(row(page)).toContainText('2 de 3 frases');
});

test('apagar no cadastro uma frase com card avisa antes; voltar não grava e salvar grava', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Aviso de cards', READY);
  await page.goto(detailUrl(id));
  await addAll(page).click();
  await expect(row(page)).toContainText('todas as 3 frases');

  await page.goto(`/textos/${id}/editar`);
  const frases = page.getByRole('list', { name: 'Frases' });
  await frases.getByRole('button', { name: /Frase 2\./ }).click();
  await page.getByRole('button', { name: 'Apagar', exact: true }).click();
  const footerStatus = page.locator('footer [role=status]');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(warning(page)).toContainText('1 frase que saiu deste texto está nos cards.');
  expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
  await warning(page).getByRole('button', { name: 'Voltar ao texto' }).click();
  await expect(warning(page)).toHaveCount(0);
  await expect(footerStatus).toHaveText('Mudanças não salvas');

  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await warning(page).getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(footerStatus).toHaveText('Salvo');
  await page.goto(detailUrl(id));
  await expect(row(page)).toContainText('todas as 2 frases');
});

test('com a rede toda fora nada muda na tela, e "Tentar de novo" conclui quando ela volta', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|net::ERR|Failed to fetch/);
  await login(page);
  const { id } = await makeText(page, 'Cards sem rede', READY);

  await page.goto(unravelUrl(id));
  await expect(add(page)).toBeVisible();
  await context.setOffline(true);
  await add(page).click();
  await expect(page.getByText('Não foi possível adicionar.')).toBeVisible();
  await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
  await checkAxeAndScroll(page, 'desvendar sem rede');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(inCards(page)).toBeVisible();
  await expect(page.getByText('Não foi possível adicionar.')).toHaveCount(0);

  await context.setOffline(true);
  await inCards(page).click();
  await expect(page.getByText('Não foi possível tirar.')).toBeVisible();
  await expect(inCards(page)).toHaveAttribute('aria-pressed', 'true');
  await context.setOffline(false);

  await page.goto(detailUrl(id));
  await expect(row(page)).toContainText('1 de 3 frases');
  await context.setOffline(true);
  await addAll(page).click();
  await expect(page.getByText('Não foi possível adicionar.')).toBeVisible();
  await expect(row(page)).toContainText('1 de 3 frases');
  await checkAxeAndScroll(page, 'detalhe sem rede');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(row(page)).toContainText('todas as 3 frases');
});
