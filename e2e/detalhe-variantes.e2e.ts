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
const tab = (page: Page, name: string | RegExp) =>
  page.getByRole('group', { name: 'Variante' }).getByRole('button', { name });
const query = (page: Page) => new URL(page.url()).search;

// Duas variantes com traduções diferentes, para a tela dizer qual está aberta.
async function twoVariants(page: Page, title: string) {
  const { id } = await makeText(page, title, { audio: true, timings: TIMINGS });
  await labelVariant(title, 0, 'Longa');
  await addVariant(title, 'Curta', { sharedAudio: true });
  await patchSentences(
    title,
    1,
    [1, 2, 3].map((n) => ({ translation: `Versão curta ${n}.`, timing: TIMINGS[n - 1] ?? null })),
  );
  const [first, second] = await variantIds(title);
  return { id, first: first ?? '', second: second ?? '' };
}

test.describe('C-07: a variante aberta mora na URL', () => {
  test('trocar, recarregar, abrir o link direto e voltar à primeira', async ({ page }) => {
    await login(page);
    const { id, second } = await twoVariants(page, 'Variante na URL');
    await page.goto(detailUrl(id));

    // A primeira não aparece na URL.
    await expect(tab(page, /^Longa/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Tradução 1.')).toBeVisible();
    expect(query(page)).toBe('');

    // Trocar muda a URL (sem empilhar no histórico) e a lista de frases.
    const historyBefore = await page.evaluate(() => history.length);
    await tab(page, /^Curta/).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}\\?variante=${second}$`));
    await expect(tab(page, /^Curta/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Versão curta 1.')).toBeVisible();
    await expect(page.getByText('Tradução 1.')).toHaveCount(0);
    expect(await page.evaluate(() => history.length)).toBe(historyBefore);

    // Recarregar e abrir o link direto (carga completa, SSR) mantêm a variante.
    await page.reload();
    await expect(tab(page, /^Curta/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Versão curta 2.')).toBeVisible();
    await page.goto(detailUrl(id, second));
    await expect(tab(page, /^Curta/)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Versão curta 3.')).toBeVisible();

    // De volta à primeira, o parâmetro some.
    await tab(page, /^Longa/).click();
    await expect(page.getByText('Tradução 1.')).toBeVisible();
    await expect.poll(() => query(page)).toBe('');
  });

  test('variante apagada, desconhecida ou a primeira por extenso: abre a primeira e a URL se corrige', async ({
    page,
  }) => {
    await login(page);
    const { id, first, second } = await twoVariants(page, 'Variante some');

    // A primeira escrita por extenso e um valor sem sentido: a URL passa a dizer o que a tela mostra.
    await page.goto(detailUrl(id, first));
    await expect(tab(page, /^Longa/)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => query(page)).toBe('');
    await page.goto(detailUrl(id, 'qualquer-coisa'));
    await expect(tab(page, /^Longa/)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => query(page)).toBe('');

    // A segunda aberta pelo link e depois apagada no banco: o mesmo link abre a primeira, que agora é a única.
    await page.goto(detailUrl(id, second));
    await expect(tab(page, /^Curta/)).toHaveAttribute('aria-pressed', 'true');
    await removeVariant('Variante some', 1);
    await page.goto(detailUrl(id, second));
    await expect(page.getByRole('heading', { name: 'Variante some', level: 1 })).toBeVisible();
    await expect(page.getByText('Tradução 1.')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Variante' })).toHaveCount(0);
    await expect.poll(() => query(page)).toBe('');
  });
});

test.describe('C-10: o que se salvou na edição aparece ao voltar', () => {
  test('salvar o título e uma tradução e voltar pelo histórico mostra o novo, sem recarregar', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Antes de salvar', { audio: true, timings: TIMINGS });
    await page.goto('/textos');
    await page.getByRole('link', { name: 'Antes de salvar' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
    await expect(page.getByText('Tradução 1.')).toBeVisible();

    await page.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Editar texto', level: 1 })).toBeVisible();
    await page.getByRole('textbox', { name: 'Título' }).fill('Depois de salvar');
    await page.getByRole('button', { name: /^Traduções e notas/ }).click();
    await page.getByRole('textbox', { name: 'Tradução da frase 1' }).fill('Tradução corrigida.');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.locator('footer').getByRole('status')).toHaveText('Salvo');

    // Voltar pelo histórico (passo 2, passo 1, Detalhe): o Detalhe busca a versão atual ao abrir.
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
    await expect(page.getByRole('heading', { name: 'Depois de salvar', level: 1 })).toBeVisible();
    await expect(page.getByText('Tradução corrigida.')).toBeVisible();
    await expect(page.getByText('Tradução 1.', { exact: true })).toHaveCount(0);
  });
});
