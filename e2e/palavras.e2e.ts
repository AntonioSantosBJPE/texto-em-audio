import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { checkAxeAndScroll } from './support/study';
import { createText } from './support/texts';
import { unravelUrl } from './support/unravel';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const BODY = 'The uncle is happy. I am happy. Uncle Bob sings.';
const list = (page: Page) => page.getByRole('region', { name: 'Lista de palavras' });
const row = (page: Page, term: string) => page.locator(`#word-row-${term}`);
const search = (page: Page) => page.getByRole('textbox', { name: 'Buscar palavra ou significado' });
const chosen = (page: Page) => page.getByRole('group', { name: 'Status' }).getByRole('button', { pressed: true });
const heading = (page: Page, term: string) => page.getByRole('heading', { name: term, exact: true });

async function seed(page: Page) {
  await login(page);
  await createText(page, 'Palavras do tio', { body: BODY, tag: 'aula' });
  await page.goto('/palavras');
  await expect(row(page, 'uncle')).toBeVisible();
}

test('C-07: busca, filtro, ordem e palavra aberta sobrevivem a recarregar e voltar', async ({ page }) => {
  await seed(page);
  await search(page).pressSequentially('un');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'un');
  await expect(search(page)).toHaveValue('un');
  await list(page)
    .getByRole('button', { name: /^Novas/ })
    .click();
  await list(page).getByRole('button', { name: 'A–Z' }).click();
  await list(page).getByRole('button', { name: 'Tag: todas' }).click();
  await page.getByRole('menuitemradio', { name: 'aula' }).click();
  await expect(page).toHaveURL(/q=un/);
  await expect(page).toHaveURL(/status=novas/);
  await expect(page).toHaveURL(/ordem=az/);
  await expect(page).toHaveURL(/tag=aula/);
  await row(page, 'uncle').click();
  await expect(page).toHaveURL((url) => url.pathname === '/palavras/uncle' && url.searchParams.get('q') === 'un');

  await page.reload();
  await expect(heading(page, 'uncle')).toBeVisible();
  await expect(search(page)).toHaveValue('un');
  await expect(list(page).getByRole('button', { name: /^Novas/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(list(page).getByRole('button', { name: 'A–Z' })).toHaveAttribute('aria-pressed', 'true');
  await expect(list(page).getByRole('button', { name: 'Tag: aula' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === '/palavras' && url.searchParams.get('q') === 'un');
  await expect(search(page)).toHaveValue('un');
  await expect(row(page, 'uncle')).toBeVisible();
  await page.goForward();
  await expect(heading(page, 'uncle')).toBeVisible();
});

test('C-10: teclado muda status e palavra, o significado se salva e o card entra pela frase', async ({ page }) => {
  await seed(page);
  await page.keyboard.press('/');
  await expect(search(page)).toBeFocused();
  await search(page).blur();
  await row(page, 'happy').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'happy')).toBeVisible();
  await page.keyboard.press('3');
  await expect(chosen(page)).toHaveText('Conhecida');
  await expect(row(page, 'happy')).toContainText('conhecida');
  await expect(page.getByText('salvo', { exact: true })).toBeVisible();

  // No campo, os números e as setas são do campo.
  await page.getByRole('textbox', { name: 'Significado', exact: true }).pressSequentially('feliz 2');
  await page.keyboard.press('ArrowDown');
  await expect(chosen(page)).toHaveText('Conhecida');
  await expect(heading(page, 'happy')).toBeVisible();
  await page.getByRole('textbox', { name: 'Anotação' }).fill('adjetivo');
  await page.getByRole('textbox', { name: 'Anotação' }).blur();
  await expect(page.getByText('salvo', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Cards', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Nos cards' })).toHaveCount(1);

  await page.reload();
  await expect(chosen(page)).toHaveText('Conhecida');
  await expect(page.getByRole('textbox', { name: 'Significado', exact: true })).toHaveValue('feliz 2');
  await expect(page.getByRole('textbox', { name: 'Anotação' })).toHaveValue('adjetivo');
  await expect(page.getByRole('button', { name: 'Nos cards' })).toHaveCount(1);
  await expect(page.getByText('nova → conhecida')).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await expect(heading(page, 'happy')).toHaveCount(0);
  await page.keyboard.press('ArrowUp');
  await expect(heading(page, 'happy')).toBeVisible();
});

test('"Ver no dicionário", no quadro da leitura, abre a palavra', async ({ page }) => {
  await login(page);
  const id = await createText(page, 'Palavras do tio', { body: BODY });
  await page.goto(unravelUrl(id));
  await page
    .locator('[data-word]', { hasText: /^uncle$/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('link', { name: 'Ver no dicionário' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/palavras/uncle' && url.searchParams.get('idioma') === 'en');
  await expect(heading(page, 'uncle')).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname.endsWith('/desvendar'));
});

test.describe('celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('C-10: a palavra é uma tela própria, com o foco no título, e voltar traz a lista filtrada', async ({ page }) => {
    await seed(page);
    await search(page).pressSequentially('unc');
    await row(page, 'uncle').click();
    await expect(heading(page, 'uncle')).toBeFocused();
    await expect(list(page)).toBeHidden();
    await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'unc');
    await page.getByRole('link', { name: 'Palavras', exact: true }).first().click();
    await expect(search(page)).toHaveValue('unc');
    await expect(row(page, 'uncle')).toBeFocused();
    await page.goForward();
    await expect(heading(page, 'uncle')).toBeVisible();
  });
});

test('C-10: axe e rolagem na lista, sem resultado, no detalhe, no agrupar e no vazio', async ({ page }) => {
  await login(page);
  await page.goto('/palavras');
  await expect(page.getByText('Nenhuma palavra ainda')).toBeVisible();
  await checkAxeAndScroll(page, 'Palavras vazia');

  await createText(page, 'Palavras do tio', { body: BODY, tag: 'aula' });
  await page.goto('/palavras');
  await expect(row(page, 'uncle')).toBeVisible();
  await checkAxeAndScroll(page, 'lista');
  await page.goto('/palavras?q=zebra');
  await expect(page.getByText('Nada encontrado para “zebra”')).toBeVisible();
  await checkAxeAndScroll(page, 'sem resultado');
  await page.goto('/palavras/uncle');
  await expect(page.getByRole('textbox', { name: 'Anotação' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ouvir' }).first()).toBeVisible();
  await checkAxeAndScroll(page, 'detalhe');
  await page.getByRole('button', { name: 'Agrupar com…' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('textbox', { name: 'Buscar ou digitar a palavra base' }).fill('bob');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('forma de bob')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agrupar com…' })).toBeFocused();
});

test('agrupar, separar e trocar de base continuam certos depois da releitura do servidor', async ({ page }) => {
  await seed(page);
  const group = async (base: string) => {
    await page.getByRole('button', { name: 'Agrupar com…' }).click();
    await page.getByRole('textbox', { name: 'Buscar ou digitar a palavra base' }).fill(base);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  await row(page, 'am').click();
  await group('is');
  // As frases da base só mudam quando o servidor responde de novo.
  await expect(row(page, 'is')).toContainText('2 frases');
  await expect(row(page, 'am')).toHaveCount(0);
  await expect(row(page, 'is')).toHaveAttribute('aria-current', 'true');
  await expect(heading(page, 'am')).toBeVisible();
  await expect(page.getByText('forma de is')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agrupar com…' })).toBeFocused();

  // A base entra em outra e leva a forma junto.
  await page.goto('/palavras/is');
  await group('uncle');
  await expect(row(page, 'uncle')).toContainText('3 frases');
  await expect(row(page, 'uncle')).toContainText('+2 formas');
  await expect(row(page, 'is')).toHaveCount(0);
  await expect(row(page, 'uncle')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText('forma de uncle')).toBeVisible();

  await page.getByRole('button', { name: 'Separar is' }).click();
  await expect(row(page, 'is')).toHaveAttribute('aria-current', 'page');
  await expect(row(page, 'uncle')).toContainText('+1 forma');
  await expect(page.getByText('salvo', { exact: true })).toBeVisible();

  await page.reload();
  await expect(row(page, 'is')).toHaveAttribute('aria-current', 'page');
  await expect(row(page, 'uncle')).toContainText('+1 forma');
  await expect(row(page, 'am')).toHaveCount(0);
});

// Termos curtos, e o bastante para a lista passar da altura da janela.
const MANY =
  'ant bee cat dog elk fox gnu hen ibis jay kite lark mole newt owl pig quail rat seal toad urchin vole wasp yak';

// O que passa da própria caixa: termo cortado, controle fora da coluna, coluna por cima da outra.
const layoutProblems = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const list = document.getElementById('word-list') as HTMLElement;
    const pane = list.nextElementSibling as HTMLElement;
    for (const box of [list, pane]) {
      if (box.offsetParent === null) continue;
      const { left, right } = box.getBoundingClientRect();
      for (const node of box.querySelectorAll<HTMLElement>('a, button, input, textarea, p, mark')) {
        const rect = node.getBoundingClientRect();
        if (rect.width <= 1 || node.closest('.sr-only')) continue;
        // O "‹ Palavras" recua 4 px para alinhar o desenho do ícone.
        if (rect.left < left - 4.5 || rect.right > right + 1)
          problems.push(`fora: ${node.textContent || node.tagName}`);
      }
    }
    for (const term of list.querySelectorAll<HTMLElement>('[id^="word-row-"] > span:first-child')) {
      if (term.offsetParent !== null && term.scrollWidth > term.clientWidth)
        problems.push(`cortado: ${term.textContent}`);
    }
    if (list.offsetParent !== null && pane.offsetParent !== null) {
      if (list.getBoundingClientRect().right > pane.getBoundingClientRect().left) problems.push('colunas sobrepostas');
      if (list.getBoundingClientRect().width < 299.5)
        problems.push(`lista com ${list.getBoundingClientRect().width} px`);
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) problems.push('rolagem horizontal');
    return problems;
  });

test('duas colunas só onde a lista cabe: nada é cortado nem se sobrepõe de 621 a 1280 px', async ({ page }) => {
  await seed(page);
  // Uma largura por vez, na mesma página.
  // biome-ignore-start lint/performance/noAwaitInLoops: os passos são em sequência
  for (const width of [621, 700, 768, 820, 900, 999, 1000, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const columns = width >= 1000;
    await page.goto('/palavras');
    await expect(row(page, 'uncle')).toBeVisible();
    expect(await layoutProblems(page), `${width} px, lista`).toEqual([]);
    await row(page, 'uncle').click();
    await expect(page.getByRole('button', { name: 'Ouvir' }).first()).toBeVisible();
    expect(await layoutProblems(page), `${width} px, palavra`).toEqual([]);
    await expect(list(page)).toBeVisible({ visible: columns });
    const back = page.getByRole('main').getByRole('link', { name: 'Palavras', exact: true });
    await expect(back).toBeVisible({ visible: !columns });
    if (columns) continue;
    await expect(page.getByRole('heading', { level: 1, name: 'uncle' })).toBeFocused();
    await back.click();
    await expect(row(page, 'uncle')).toBeFocused();
  }
  // biome-ignore-end lint/performance/noAwaitInLoops: os passos são em sequência
});

test('trocar de palavra não leva a tela ao topo, e a marcada fica à vista', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await login(page);
  await createText(page, 'Bichos', { body: `${MANY}.` });
  await page.goto('/palavras');
  await row(page, 'vole').scrollIntoViewIfNeeded();
  const scroll = () => page.evaluate(() => window.scrollY);
  const before = await scroll();
  expect(before).toBeGreaterThan(200);
  await row(page, 'vole').click();
  await expect(heading(page, 'vole')).toBeInViewport();
  expect(await scroll()).toBe(before);
  await page.keyboard.press('ArrowUp');
  await expect(heading(page, 'urchin')).toBeInViewport();
  await expect(row(page, 'urchin')).toBeInViewport();
  expect(await scroll()).toBeGreaterThan(200);
});

test('endereço com idioma ou termo inválido abre a tela', async ({ page }) => {
  await seed(page);
  for (const url of ['/palavras?idioma=zz', '/palavras?idioma=EN']) {
    // biome-ignore lint/performance/noAwaitInLoops: os passos são em sequência
    const response = await page.goto(url);
    expect(response?.status(), url).toBe(200);
    await expect(row(page, 'uncle')).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/palavras/${'a'.repeat(300)}`);
  await expect(page.getByRole('alert')).toContainText('não está no dicionário');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
