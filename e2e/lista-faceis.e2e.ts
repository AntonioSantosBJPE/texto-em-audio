import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { addListens, countKnownWords, resetSettings, resetTexts, setWordStatus } from './support/db';
import { expect, test } from './support/fixtures';
import { capture } from './support/hard';
import { checkAxeAndScroll } from './support/study';
import { createText } from './support/texts';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const cards = (page: Page) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 2 }) });
const titles = (page: Page) => cards(page).getByRole('heading', { level: 2 });
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });

async function chooseEasiest(page: Page) {
  await page.getByRole('button', { name: /^Ordenar:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Mais fáceis primeiro' }).click();
  await expect(page).toHaveURL(/\/textos\?ordem=faceis$/);
}

test('C-05: triar um texto e voltar à lista mostra o número e a ordem novos, iguais aos do Detalhe', async ({
  page,
}) => {
  await login(page);
  await createText(page, 'Animais', { body: 'Cat dog sun moon.' });
  const nature = await createText(page, 'Natureza', { body: 'Tree rock fish bird.' });
  await setWordStatus(['cat'], 'known');

  await page.goto('/textos');
  await expect(card(page, 'Animais')).toContainText('25% conhecidas · 3 novas');
  await expect(card(page, 'Natureza')).toContainText('0% conhecidas · 4 novas');
  await expect(titles(page)).toHaveText(['Natureza', 'Animais']);
  await chooseEasiest(page);
  await expect(titles(page)).toHaveText(['Animais', 'Natureza']);
  await expect(page.getByText('A ordem ainda ajuda pouco')).toHaveCount(0);

  await card(page, 'Natureza').getByRole('link', { name: 'Natureza' }).click();
  await page.getByRole('link', { name: /revisar triagem/ }).click();
  await expect(page).toHaveURL(new RegExp(`/textos/${nature}/vocabulario$`));
  const term = page.getByRole('heading', { level: 2 }).first();
  for (const word of ['tree', 'rock']) {
    // biome-ignore lint/performance/noAwaitInLoops: um atalho por vez, no ritmo do teclado
    await expect(term).toHaveText(word);
    await page.keyboard.press('k');
  }
  await expect(term).toHaveText('fish');
  await page.keyboard.press('k');
  await expect.poll(countKnownWords).toBe(4);

  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/textos\?ordem=faceis$/);
  await expect(card(page, 'Natureza')).toContainText('75% conhecidas · 1 nova');
  await expect(titles(page)).toHaveText(['Natureza', 'Animais']);

  await card(page, 'Natureza').getByRole('link', { name: 'Natureza' }).click();
  const block = page.locator('section', { has: page.getByRole('heading', { name: 'Vocabulário' }) });
  await expect(block).toContainText('75%');
  await expect(block).toContainText('1 nova');
});

test('pouca triagem: o aviso diz qual texto e leva à triagem dele', async ({ page }) => {
  await login(page);
  const first = await createText(page, 'Primeiro', { body: 'Cat dog.' });
  await createText(page, 'Segundo', { body: 'Sun moon star.' });

  await page.goto('/textos?ordem=faceis');
  // A página aberta direto já vem ordenada do servidor: menos novas primeiro.
  await expect(titles(page)).toHaveText(['Primeiro', 'Segundo']);
  await page.getByRole('link', { name: 'Fazer a triagem do #001' }).click();
  await expect(page).toHaveURL(new RegExp(`/textos/${first}/vocabulario$`));
});

test('com a lista aberta, a triagem noutra aba atualiza números e ordem e o foco continua no cartão', async ({
  page,
  context,
}) => {
  await login(page);
  await createText(page, 'Animais', { body: 'Cat dog sun moon.' });
  const nature = await createText(page, 'Natureza', { body: 'Tree rock.' });
  await setWordStatus(['cat'], 'known');
  await page.goto('/textos?ordem=faceis');
  await expect(titles(page)).toHaveText(['Animais', 'Natureza']);
  const link = page.getByRole('link', { name: 'Animais' });
  await link.focus();

  const other = await context.newPage();
  await other.goto(`/textos/${nature}/vocabulario`);
  await expect(other.getByRole('heading', { level: 2 }).first()).toHaveText('tree');
  await other.keyboard.press('k');

  await expect(card(page, 'Natureza')).toContainText('50% conhecidas · 1 nova');
  await expect(titles(page)).toHaveText(['Natureza', 'Animais']);
  await expect(link).toBeFocused();
  await other.close();
});

test('entrar direto na ordem nova usa o que o servidor leu, sem pedir o vocabulário de novo', async ({ page }) => {
  await login(page);
  await createText(page, 'Animais', { body: 'Cat dog.' });
  const fetches: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/')) fetches.push(request.url());
  });
  await page.goto('/textos?ordem=faceis');
  await expect(card(page, 'Animais')).toContainText('0% conhecidas · 2 novas');
  await page.waitForLoadState('networkidle');
  expect(fetches).toEqual([]);
});

// O menu fecha ao redimensionar: cada combinação abre o seu. Só quando as capturas são pedidas.
async function captureOrderMenu(page: Page) {
  const dir = process.env.CAPTURAS;
  if (dir === undefined) return;
  for (const theme of ['claro', 'escuro'] as const) {
    for (const width of [1280, 390] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, combinação por combinação
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'escuro');
      await page.getByRole('button', { name: /^Ordenar:/ }).click();
      await expect(page.getByRole('menuitemradio', { name: 'Mais fáceis primeiro' })).toBeVisible();
      await page.screenshot({ path: `${dir}/menu-${width}-${theme}.png`, animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
}

// Cartões com tudo o que a linha pode ter: tags, muitas escutas, sem novas e sem número.
async function makeCards(page: Page) {
  await createText(page, 'Uma apresentação comprida para quebrar o título em duas linhas', {
    body: 'Cat dog sun moon.',
    tag: 'curso-exemplo',
    tag2: 'apresentações-e-família',
  });
  await createText(page, 'Todo conhecido', { body: 'Tree rock.' });
  await createText(page, 'Sem número', { body: 'Um.' });
  await addListens('Uma apresentação comprida para quebrar o título em duas linhas', 123);
  await addListens('Todo conhecido', 1);
  await setWordStatus(['cat', 'tree', 'rock'], 'known');
  await setWordStatus(['um'], 'ignored');
}

test('o número chega sem mexer nos cartões, do ponto de quebra a 1280 px', async ({ page }) => {
  await login(page);
  await makeCards(page);
  let release: () => void = () => undefined;
  let held: Promise<void> = Promise.resolve();
  await page.route('**/_serverFn/**', async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  const boxes = () =>
    cards(page).evaluateAll((items) =>
      items.map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
  for (const width of [621, 700, 800, 900, 1000, 1100, 1280]) {
    held = new Promise<void>((resolve) => {
      release = resolve;
    });
    // biome-ignore lint/performance/noAwaitInLoops: uma largura por vez, na mesma página
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/textos');
    await expect(cards(page)).toHaveCount(3);
    await expect(page.getByText(/conhecidas/)).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const before = await boxes();
    release();
    await expect(card(page, 'Todo conhecido')).toContainText('100% conhecidas');
    expect(await boxes(), `${width} px`).toEqual(before);
    const spill = await cards(page).evaluateAll((items) => items.filter((item) => item.scrollWidth > item.clientWidth));
    expect(spill, `${width} px: conteúdo para fora do cartão`).toHaveLength(0);
  }
});

test('C-07: axe claro e escuro, 390 px sem rolagem, alvos de toque; números em no máximo duas linhas', async ({
  page,
}) => {
  await login(page);
  await makeCards(page);
  await page.goto('/textos');
  await expect(card(page, 'Todo conhecido')).toContainText('100% conhecidas');
  await expect(card(page, 'Sem número')).not.toContainText('conhecidas');
  await checkAxeAndScroll(page, 'recentes');
  await capture(page, 'recentes');
  await captureOrderMenu(page);
  await page.goto('/textos?ordem=faceis');
  await expect(card(page, 'Todo conhecido')).toContainText('100% conhecidas');
  await capture(page, 'faceis');
  await page.goto('/textos');
  await expect(card(page, 'Todo conhecido')).toContainText('100% conhecidas');

  await page.setViewportSize({ width: 390, height: 844 });
  // Frases e escutas numa linha e, se não couber, o vocabulário na de baixo.
  const lines = await card(page, 'Uma apresentação comprida')
    .getByText(/frase/)
    .evaluate((node) => {
      const stats = node.closest('span.basis-full') as HTMLElement;
      return Math.round(stats.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(stats).lineHeight));
    });
  expect(lines).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 1280, height: 800 });

  await setWordStatus(['cat', 'tree', 'rock'], 'new');
  await page.goto('/textos?ordem=faceis');
  await expect(page.getByRole('link', { name: /Fazer a triagem do #/ })).toBeVisible();
  await checkAxeAndScroll(page, 'pouca triagem');
  await capture(page, 'pouca-triagem');
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await page.getByRole('link', { name: /Fazer a triagem do #/ }).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
