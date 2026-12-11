import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const SEARCH_CALL = '"term"';
const isSearch = (url: string) => decodeURIComponent(url).includes(SEARCH_CALL);
const isTerm = (url: string, term: string) => decodeURIComponent(url).includes(`"s":"${term}"`);

async function seed(page: Page) {
  await login(page);
  await createText(page, 'Baker Morning', { body: 'Baker bakes bread.', tag: 'rotina' });
  await createText(page, 'Rainy Saturday', { body: 'Rain falls today.', tag: 'casa' });
  await createText(page, 'Rainy Window', { body: 'The rain taps.', tag: 'casa' });
  await setPhase('Rainy Saturday', 'practicing');
  await page.goto('/textos');
  await expect(page.getByRole('listitem')).toHaveCount(3);
}

const field = (page: Page) => page.getByRole('textbox', { name: 'Buscar textos' });
const cardTitles = (page: Page) => page.getByRole('listitem').getByRole('link');

test.describe('C-08: busca com rede atrasada', () => {
  test('digitar rápido gera uma consulta só, com o termo inteiro', async ({ page }) => {
    await seed(page);
    const calls: string[] = [];
    page.on('request', (request) => {
      if (isSearch(request.url())) calls.push(decodeURIComponent(request.url()));
    });
    await field(page).pressSequentially('rainy', { delay: 40 });
    await expect(page.getByRole('listitem')).toHaveCount(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('"s":"rainy"');
  });

  test('a resposta atrasada de um termo antigo não aparece no lugar da nova', async ({ page }) => {
    await seed(page);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let lateDone: () => void = () => {};
    const lateResponse = new Promise<void>((resolve) => {
      lateDone = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      if (!isTerm(route.request().url(), 'baker')) return route.continue();
      await held;
      await route.continue();
      lateDone();
    });
    await field(page).fill('baker');
    await field(page).press('Enter');
    await field(page).fill('rainy');
    await field(page).press('Enter');
    await expect(page.getByRole('listitem')).toHaveCount(2);

    release();
    await lateResponse;
    // A resposta de "baker" já chegou ao navegador; a tela continua com a de "rainy".
    await expect(field(page)).toHaveValue('rainy');
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await expect(cardTitles(page).filter({ hasText: 'Baker Morning' })).toHaveCount(0);
    await expect(page).toHaveURL(/busca=rainy/);
  });

  test('falha da busca mostra "Tentar de novo" e mantém os filtros', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
    await seed(page);
    await page.getByRole('button', { name: /^Praticando/ }).click();
    await page.route('**/_serverFn/**', (route) =>
      isSearch(route.request().url()) ? route.abort('failed') : route.continue(),
    );
    await field(page).fill('rainy');
    await field(page).press('Enter');
    await expect(page.getByText('Não foi possível buscar')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Praticando/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(field(page)).toHaveValue('rainy');

    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(cardTitles(page)).toHaveText(['Rainy Saturday']);
  });
});

test.describe('C-09: busca e filtros na URL', () => {
  test('recarregar e voltar de um texto mantêm busca e filtros, com campo e lista iguais', async ({ page }) => {
    await seed(page);
    await field(page).fill('rainy');
    await field(page).press('Enter');
    await page.getByRole('button', { name: /^Praticando/ }).click();
    await expect(cardTitles(page)).toHaveText(['Rainy Saturday']);
    const url = page.url();
    expect(url).toMatch(/busca=rainy/);
    expect(url).toMatch(/fase=/);

    await page.reload();
    await expect(field(page)).toHaveValue('rainy');
    await expect(page.getByRole('button', { name: /^Praticando/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(cardTitles(page)).toHaveText(['Rainy Saturday']);

    await cardTitles(page).first().click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await page.goBack();
    expect(page.url()).toBe(url);
    await expect(field(page)).toHaveValue('rainy');
    await expect(page.getByRole('button', { name: /^Praticando/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(cardTitles(page)).toHaveText(['Rainy Saturday']);
  });

  test('voltar e avançar rápido termina com campo, URL e lista do mesmo termo', async ({ page }) => {
    await seed(page);
    await field(page).fill('rainy');
    await field(page).press('Enter');
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await cardTitles(page).first().click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await page.goBack();
    await expect(page.getByRole('listitem')).toHaveCount(2);
    // Segunda entrada de histórico com outro termo: menu "Textos" abre a lista limpa e a busca troca o termo.
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('listitem')).toHaveCount(3);
    await field(page).fill('baker');
    await field(page).press('Enter');
    await expect(cardTitles(page)).toHaveText(['Baker Morning']);

    // Entradas do histórico: lista com "rainy", edição (já substituída), lista limpa trocada para "baker".
    // Sem esperar a tela entre os saltos.
    await page.goBack();
    await page.goForward();
    await page.goBack();
    await page.goForward();
    await expect(page).toHaveURL(/busca=baker/);
    await expect(field(page)).toHaveValue('baker');
    await expect(cardTitles(page)).toHaveText(['Baker Morning']);

    await page.goBack();
    await expect(page).toHaveURL(/busca=rainy/);
    await expect(field(page)).toHaveValue('rainy');
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await expect(cardTitles(page).filter({ hasText: 'Baker Morning' })).toHaveCount(0);
  });

  test('o menu "Textos" limpa busca e filtros', async ({ page }) => {
    await seed(page);
    await page.goto('/textos?busca=rainy&fase=praticando');
    await expect(cardTitles(page)).toHaveText(['Rainy Saturday']);
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page).toHaveURL(/\/textos$/);
    await expect(field(page)).toHaveValue('');
    await expect(page.getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Todos 3' })).toHaveAttribute('aria-pressed', 'true');
  });
});

async function archive(page: Page, title: string) {
  await page.getByRole('button', { name: `Ações do texto ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Arquivar' }).click();
  await expect(cardTitles(page).filter({ hasText: title })).toHaveCount(0);
}

for (const theme of ['light', 'dark'] as const) {
  test(`C-15: axe sem violações na lista, nos arquivados, nos menus e no diálogo (${theme})`, async ({
    page,
    context,
    baseURL,
  }) => {
    await seed(page);
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL ?? '' }]);
    await archive(page, 'Baker Morning');
    await page.goto('/textos');
    await expect(page.getByRole('listitem')).toHaveCount(2);
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole('button', { name: 'Filtrar por tag' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.keyboard.press('Escape');
    // O menu fechado só sai do DOM alguns quadros depois; sem esperar, o seguinte abre e o seletor acha dois.
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.getByRole('button', { name: /^Ordenar/ }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    await page.getByRole('button', { name: 'Ações do texto Rainy Window' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.getByRole('button', { name: 'Cancelar' }).click();

    await field(page).fill('nada disso existe');
    await field(page).press('Enter');
    await expect(page.getByText('Nenhum texto encontrado')).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.goto('/textos/arquivados');
    await expect(page.getByRole('heading', { name: 'Arquivados', level: 1 })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Ações do texto Baker Morning' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
  });
}

test.describe('C-15: celular (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('sem rolagem horizontal e com área de toque de 44 px', async ({ page }) => {
    await seed(page);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);

    const boxes = await Promise.all(
      [
        page.getByRole('search'),
        page.getByLabel('Ordenar: Recentes'),
        page.getByLabel('Ações do texto Rainy Window'),
        page.getByRole('link', { name: /Novo/ }),
      ].map((locator) => locator.boundingBox()),
    );
    const heights = boxes.map((box) => box?.height ?? 0);
    expect(
      heights.every((height) => height >= 44),
      heights.join(', '),
    ).toBe(true);

    // Etiquetas e "+ tag": a área de toque é invisível e passa de 44 px; mede-se por onde o toque cai.
    for (const chip of [page.getByRole('button', { name: /^Praticando/ }), page.getByLabel('Filtrar por tag')]) {
      // biome-ignore lint/performance/noAwaitInLoops: duas etiquetas, em sequência
      await chip.scrollIntoViewIfNeeded();
      const box = await chip.boundingBox();
      if (box === null) throw new Error('etiqueta sem caixa');
      const reach = (dy: number) =>
        page.evaluate(
          ([px, py]) => document.elementFromPoint(px ?? 0, py ?? 0)?.closest('button')?.textContent ?? '',
          [box.x + box.width / 2, box.y + box.height / 2 + dy],
        );
      const label = (await chip.textContent()) ?? '';
      expect(await reach(-21)).toBe(label);
      expect(await reach(21)).toBe(label);
    }

    await archive(page, 'Baker Morning');
    await page.goto('/textos/arquivados');
    await expect(page.getByRole('listitem')).toHaveCount(1);
    expect(await fits()).toBe(true);
    const crumb = await page
      .getByRole('link', { name: /Textos/ })
      .first()
      .boundingBox();
    expect(crumb?.height).toBeGreaterThanOrEqual(44);
  });
});
