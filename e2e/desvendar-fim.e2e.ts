import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { readPhaseChanges, resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { addVariant, labelVariant, makeText, variantIds } from './support/study';
import { expectSentence, next, pathOf, readPhase, search, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const submit = (page: Page) => page.getByRole('button', { name: 'Mudar para Praticar' });
const option = (page: Page, value: number) =>
  page
    .getByRole('radiogroup')
    .locator('label')
    .filter({ hasText: `${value}%` });

// Abre na última das duas frases e conclui.
async function toTheEnd(page: Page, id: string, variante?: string) {
  await page.goto(unravelUrl(id, 2, variante));
  await expectSentence(page, 2);
  await next(page).click();
  await expect(page.getByRole('heading', { name: 'Você chegou ao fim das 2 frases' })).toBeVisible();
}

async function inPractice(page: Page, id: string) {
  await expect.poll(() => pathOf(page)).toBe(`/textos/${id}/praticar`);
  await expect(page.getByRole('navigation', { name: 'Modo' }).getByRole('link', { name: 'Praticar' })).toHaveAttribute(
    'aria-current',
    'page',
  );
}

test('C-09: em "Desvendando", avaliar grava a fase e abre o Praticar na mesma variante', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Fim avaliado', { sentences: 2, audio: true });
  await labelVariant('Fim avaliado', 0, 'Longa');
  await addVariant('Fim avaliado', 'Curta', { sharedAudio: true });
  const [, second] = await variantIds('Fim avaliado');
  await setPhase('Fim avaliado', 'unraveling');

  await toTheEnd(page, id, second);
  await option(page, 80).click();
  await submit(page).click();
  await inPractice(page, id);
  expect(search(page)).toEqual({ variante: second });
  expect(await readPhase('Fim avaliado')).toBe('practicing');
  expect(await readPhaseChanges('Fim avaliado')).toEqual([['unraveling', 'practicing', 80]]);

  // A entrada foi substituída: o Voltar não devolve o painel de fim.
  await page.goBack();
  await expect.poll(() => pathOf(page)).not.toBe(`/textos/${id}/desvendar`);
});

test('C-09: "Praticar sem mudar a fase" não grava nada', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Fim sem mudar', { sentences: 2, audio: true });
  await setPhase('Fim sem mudar', 'unraveling');

  await toTheEnd(page, id);
  await page.getByRole('link', { name: 'Praticar sem mudar a fase' }).click();
  await inPractice(page, id);
  expect(await readPhase('Fim sem mudar')).toBe('unraveling');
  expect(await readPhaseChanges('Fim sem mudar')).toEqual([]);
});

test('C-10: em "Novo", as duas passagens entram juntas, e reenviar depois da resposta perdida não duplica', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
  await login(page);
  const { id } = await makeText(page, 'Fim em novo', { sentences: 2, audio: true });
  await toTheEnd(page, id);

  // O servidor grava e a resposta se perde no caminho.
  let lost = false;
  await page.route('**/_serverFn/**', async (route) => {
    if (lost || !route.request().postData()?.includes('toPhase')) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort('failed');
  });
  await option(page, 95).click();
  await submit(page).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível mudar a fase');
  const both = [
    ['new', 'unraveling', null],
    ['unraveling', 'practicing', 95],
  ];
  expect(await readPhaseChanges('Fim em novo')).toEqual(both);

  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await inPractice(page, id);
  expect(await readPhaseChanges('Fim em novo')).toEqual(both);
  expect(await readPhase('Fim em novo')).toBe('practicing');
});
