import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  addVariant,
  detailUrl,
  labelVariant,
  makeText,
  patchSentences,
  patchText,
  removeVariant,
  variantIds,
} from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const TIMINGS: ([number, number] | null)[] = [
  [0, 1200],
  [1800, 3600],
  [4200, 5700],
];
const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });
const tab = (page: Page, name: string | RegExp) =>
  page.getByRole('group', { name: 'Variante' }).getByRole('button', { name });
const search = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const pathOf = (page: Page) => new URL(page.url()).pathname;

// Duas variantes: "Longa", completa, e "Curta", com o mesmo áudio e sem marcação.
async function twoVariants(page: Page, title: string, options: { curtaMarked?: boolean } = {}) {
  const { id } = await makeText(page, title, { audio: true, timings: TIMINGS });
  await labelVariant(title, 0, 'Longa');
  await addVariant(title, 'Curta', { sharedAudio: true });
  if (options.curtaMarked === true) {
    await patchSentences(
      title,
      1,
      TIMINGS.map((timing) => ({ timing })),
    );
  }
  const [first, second] = await variantIds(title);
  return { id, first: first ?? '', second: second ?? '' };
}

test.describe('C-08: o que abre o Detalhe', () => {
  test('o cartão da lista, ativo e arquivado, abre o Detalhe', async ({ page }) => {
    await login(page);
    const active = await makeText(page, 'Cartão ativo');
    const archived = await makeText(page, 'Cartão arquivado');
    await patchText('Cartão arquivado', { archived: true });

    await page.goto('/textos');
    await page.getByRole('link', { name: 'Cartão ativo' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${active.id}$`));
    await expect(page.getByRole('heading', { name: 'Cartão ativo', level: 1 })).toBeVisible();

    await page.goto('/textos/arquivados');
    await page.getByRole('link', { name: 'Cartão arquivado' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${archived.id}$`));
    await expect(page.getByRole('heading', { name: 'Cartão arquivado', level: 1 })).toBeVisible();
    await expect(page.getByText(/· arquivado/)).toBeVisible();
  });

  test('o mini-player abre o Detalhe na variante que toca, a primeira sem parâmetro', async ({ page }) => {
    await login(page);
    const { id, second } = await twoVariants(page, 'Mini abre Detalhe', { curtaMarked: true });
    await page.goto(detailUrl(id, second));
    await tab(page, /^Curta/).click();
    // Tocar uma frase da segunda variante: o mini-player passa a mostrar o texto e a variante.
    await page.getByRole('button', { name: /Frase 1\./ }).click();
    await expect(MINI(page)).toContainText('Mini abre Detalhe');
    await expect(MINI(page)).toContainText('Curta');

    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
    await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
    await MINI(page)
      .getByRole('link', { name: /Mini abre Detalhe/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}\\?variante=${second}$`));
    await expect(tab(page, /^Curta/)).toHaveAttribute('aria-pressed', 'true');

    // Tocando a primeira, o link não leva parâmetro.
    await tab(page, /^Longa/).click();
    await page.getByRole('button', { name: /Frase 1\./ }).click();
    await expect(MINI(page)).toContainText('Longa');
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
    await MINI(page)
      .getByRole('link', { name: /Mini abre Detalhe/ })
      .click();
    await expect(page.getByRole('heading', { name: 'Mini abre Detalhe', level: 1 })).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    await expect(tab(page, /^Longa/)).toHaveAttribute('aria-pressed', 'true');
  });

  test('"Concluir" na edição abre o Detalhe do texto', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Concluir abre Detalhe', { audio: true, timings: TIMINGS });
    await page.goto(`/textos/${id}/editar?passo=3`);
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
    await expect(page.getByRole('heading', { name: 'Concluir abre Detalhe', level: 1 })).toBeVisible();
  });

  test('"Editar", "Enviar áudio" e "Marcar frases" abrem o passo e a variante certos, também na segunda', async ({
    page,
  }) => {
    await login(page);
    const marking = await twoVariants(page, 'Marcação da segunda');
    const noAudio = await makeText(page, 'Áudio da segunda', { audio: true, timings: TIMINGS });
    await labelVariant('Áudio da segunda', 0, 'Longa');
    await addVariant('Áudio da segunda', 'Curta');
    const noAudioSecond = (await variantIds('Áudio da segunda'))[1] ?? '';

    // "Editar" na primeira: sem parâmetro. Na segunda: com ele, e a edição abre a segunda.
    await page.goto(detailUrl(marking.id));
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${marking.id}/editar$`));
    await page.goto(detailUrl(marking.id, marking.second));
    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${marking.id}/editar\\?variante=${marking.second}$`));

    // "Marcar frases" na segunda: passo 3, modo de marcar e a variante dela (aberta com o áudio compartilhado).
    await page.goto(detailUrl(marking.id, marking.second));
    await expect(page.getByText('Falta marcar 3 de 3 frases.')).toBeVisible();
    await page.getByRole('link', { name: 'Marcar frases' }).click();
    expect(pathOf(page)).toBe(`/textos/${marking.id}/editar`);
    expect(search(page)).toEqual({ passo: '3', modo: 'marcar', variante: marking.second });
    await expect(page.getByRole('button', { name: 'Voltar ao passo 3' })).toBeVisible();
    // Sem marca nenhuma, o botão principal do modo começa pela primeira frase: é a variante sem marcas que está aberta.
    await expect(page.locator('#mark-main')).toContainText('Começar');

    // "Enviar áudio" na segunda: passo 3 e a aba da variante dela.
    await page.goto(detailUrl(noAudio.id, noAudioSecond));
    await expect(page.getByText('Falta o áudio.')).toBeVisible();
    await page.getByRole('link', { name: 'Enviar áudio' }).click();
    expect(pathOf(page)).toBe(`/textos/${noAudio.id}/editar`);
    expect(search(page)).toEqual({ passo: '3', variante: noAudioSecond });
    await expect(page.getByRole('button', { name: /^Curta/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Arquivo de áudio')).toBeAttached();
  });

  test('a edição mantém a URL coerente ao trocar de variante e de passo', async ({ page }) => {
    await login(page);
    const { id, second } = await twoVariants(page, 'URL da edição');
    await page.goto(`/textos/${id}/editar?variante=${second}`);
    await expect(page.getByRole('heading', { name: 'Editar texto', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: /^Traduções e notas/ }).click();
    await expect.poll(() => search(page)).toEqual({ passo: '2', variante: second });
    await expect(page.getByRole('button', { name: /^Curta/ })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /^Áudio e marcação/ }).click();
    await expect.poll(() => search(page)).toEqual({ passo: '3', variante: second });
    await expect(page.getByRole('button', { name: /^Curta/ })).toHaveAttribute('aria-pressed', 'true');

    // De volta à primeira: o parâmetro some e o passo fica.
    await page.getByRole('button', { name: /^Longa/ }).click();
    await expect.poll(() => search(page)).toEqual({ passo: '3' });
    await page.getByRole('button', { name: /^Traduções e notas/ }).click();
    await expect.poll(() => search(page)).toEqual({ passo: '2' });
    await expect(page.getByRole('button', { name: /^Longa/ })).toHaveAttribute('aria-pressed', 'true');

    // Uma variante que deixou de existir abre a primeira.
    await removeVariant('URL da edição', 1);
    await page.goto(`/textos/${id}/editar?passo=3&variante=${second}`);
    await expect(page.getByLabel('Arquivo de áudio')).toBeAttached();
  });
});

test.describe('C-09: "Textos" no Detalhe', () => {
  test('aberto pela lista com filtro, "Textos" volta a ela com o filtro; por link direto, abre a lista sem filtro', async ({
    page,
  }) => {
    await login(page);
    const casa = await makeText(page, 'Alfa da casa', { tag: 'casa' });
    await makeText(page, 'Beta da rua', { tag: 'rua' });

    await page.goto('/textos?tags=casa');
    await expect(page.getByRole('link', { name: 'Alfa da casa' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Beta da rua' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Alfa da casa' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${casa.id}$`));
    await page.getByRole('main').getByRole('link', { name: 'Textos', exact: true }).click();
    await expect(page).toHaveURL(/\/textos\?tags=casa$/);
    await expect(page.getByRole('link', { name: 'Alfa da casa' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Beta da rua' })).toHaveCount(0);

    // Link direto, sem ter vindo da lista: a lista abre sem filtros.
    await page.goto(detailUrl(casa.id));
    await page.getByRole('main').getByRole('link', { name: 'Textos', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/textos');
    expect(new URL(page.url()).search).toBe('');
    await expect(page.getByRole('link', { name: 'Alfa da casa' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Beta da rua' })).toBeVisible();
  });
});
