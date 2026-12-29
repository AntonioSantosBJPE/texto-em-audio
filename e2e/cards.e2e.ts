import type { Locator, Page } from '@playwright/test';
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

// Chega ao controle só com Tab: se ele sair da ordem de tabulação, o teste cai.
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let step = 0; step < 60; step++) {
    // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez, até o foco chegar
    await page.keyboard.press('Tab');
    if (await target.evaluate((node) => node === document.activeElement)) return;
  }
  throw new Error('o Tab não chegou ao controle');
}

// Contraste de "Nos cards" em repouso, com o ponteiro e com o foco, nos dois temas: só o axe no navegador mede.
async function expectReadableInCards(page: Page) {
  for (const theme of ['claro', 'escuro']) {
    // biome-ignore-start lint/performance/noAwaitInLoops: o mesmo botão, estado por estado
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'escuro');
    await page.mouse.move(0, 0);
    expect(await axeViolations(page), `${theme}, repouso`).toEqual([]);
    await inCards(page).hover();
    expect(await axeViolations(page), `${theme}, ponteiro em cima`).toEqual([]);
    await page.mouse.move(0, 0);
    await inCards(page).focus();
    expect(await axeViolations(page), `${theme}, foco`).toEqual([]);
    // biome-ignore-end lint/performance/noAwaitInLoops: fim do percurso
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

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
  await expectReadableInCards(page);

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
  const notAdded = page.getByRole('status').filter({ hasText: 'Não foi possível adicionar.' });
  await notAdded.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(row(page)).toContainText('todas as 3 frases');
});

test('só com o teclado: botão do Desvendar, "Adicionar todas" e o diálogo do cadastro', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Cards no teclado', READY);

  await page.goto(unravelUrl(id));
  await tabTo(page, add(page));
  await page.keyboard.press('Enter');
  await expect(inCards(page)).toBeFocused();
  await expect(inCards(page)).toHaveAttribute('aria-pressed', 'true');
  // A seta troca de frase e o foco continua no botão, que mostra o estado da frase nova.
  await page.keyboard.press('ArrowRight');
  await expect(add(page)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(inCards(page)).toBeFocused();

  await page.goto(detailUrl(id));
  await tabTo(page, addAll(page));
  await page.keyboard.press('Enter');
  await expect(row(page)).toContainText('todas as 3 frases');
  await expect(row(page)).toBeFocused();

  await page.goto(`/textos/${id}/editar`);
  await page
    .getByRole('list', { name: 'Frases' })
    .getByRole('button', { name: /Frase 2\./ })
    .click();
  await page.getByRole('button', { name: 'Apagar', exact: true }).click();
  const title = page.getByRole('textbox', { name: 'Título' });
  await title.fill('Título digitado antes do aviso');
  const save = page.getByRole('button', { name: 'Salvar', exact: true });
  await tabTo(page, save);
  await page.keyboard.press('Enter');
  const back = warning(page).getByRole('button', { name: 'Voltar ao texto' });
  await expect(back).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(warning(page).getByRole('button', { name: 'Salvar', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(warning(page)).toHaveCount(0);
  await expect(save).toBeFocused();
  await expect(title).toHaveValue('Título digitado antes do aviso');
  await expect(page.locator('footer [role=status]')).toHaveText('Mudanças não salvas');
});
