import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  addVariant,
  checkAxeAndScroll,
  labelVariant,
  patchSentences,
  removeSentences,
  uploadAudio,
  variantIds,
} from './support/study';
import { createText } from './support/texts';
import { listen, reveal, TRACK_SOUND, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;
const TITLE = 'Um título muito comprido, daqueles que não cabem numa linha só no celular nem no computador';
const VARIANT = 'Variante com um rótulo muito, muito comprido para o celular';
const WORD = 'Supercalifragilisticexpialidocious'.repeat(3);
const LONG = `${'Esta frase é longa e continua por muito tempo sem parar para respirar, '.repeat(3)}${WORD}.`;
const NOTE = `**Nota longa** ${'com bastante texto, '.repeat(12)}\n\n- um item com ${WORD}\n- outro item\n\n> citação com [um link](https://exemplo.com/${WORD})`;
const TRANSLATION = `${'Esta é a tradução, também longa e sem fim. '.repeat(3)}${WORD}.`;

// Texto com título, variante, frase, tradução e nota longos; o áudio e as marcas deixam "Ouvir" ligado.
async function longText(page: Page, title = TITLE) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await createText(page, title, { body: `${LONG} Segunda frase. Terceira frase.` });
  await uploadAudio(page, id);
  await labelVariant(title, 0, VARIANT);
  await patchSentences(title, 0, [
    { translation: TRANSLATION, note: NOTE, timing: [0, 1200] },
    { translation: 'Segunda.', timing: [1800, 3300] },
    { translation: 'Terceira.', timing: [4200, 5700] },
  ]);
  return id;
}

// Cada controle que se toca tem pelo menos 44 px nos dois lados, no celular.
async function smallTargets(page: Page): Promise<string[]> {
  await animationsSettled(page);
  return page.evaluate(() => {
    const small: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('a[href], button, [role="button"]')) {
      // Link no meio de um texto (a nota) fica de fora: o alvo é a própria linha.
      if (node.tagName === 'A' && node.closest('p, li, blockquote') !== null) continue;
      // Palavra da leitura com cores (spec 2.2, D21): como o link, é alvo dentro do texto corrido.
      if (node.hasAttribute('data-word')) continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.width < 43.5 || box.height < 43.5)
        small.push(
          `${node.textContent?.trim().slice(0, 30) || node.getAttribute('aria-label')}: ${box.width}x${box.height}`,
        );
    }
    return small;
  });
}

test.describe('C-25: acessibilidade, toque e rolagem', () => {
  test('frase longa com tradução e nota: axe claro e escuro, sem rolagem horizontal, toque de 44 px', async ({
    page,
  }) => {
    const id = await longText(page);
    await page.goto(unravelUrl(id));
    await expect(page.getByRole('heading', { name: TITLE, level: 1 })).toBeVisible();
    await checkAxeAndScroll(page, 'frase escondida');

    await reveal(page).click();
    await expect(page.getByRole('heading', { name: 'Nota', level: 2 })).toBeVisible();
    await checkAxeAndScroll(page, 'tradução e nota abertas');

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTargets(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('lista no celular aberta, aviso de falha e fim: axe e toque', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    const id = await longText(page, 'Estados do Desvendar');
    await page.goto(unravelUrl(id));
    await expect(listen(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole('button', { name: /abrir a lista$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Frases' })).toBeVisible();
    for (const theme of ['light', 'dark'] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado, um tema de cada vez
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      expect(await axeViolations(page, { popupOpen: true }), `lista aberta (${theme})`).toEqual([]);
    }
    expect(await smallTargets(page), 'lista aberta').toEqual([]);
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('variantIds') ? route.abort('failed') : route.continue(),
    );
    await listen(page).click();
    await expect(page.getByRole('alert')).toContainText('Não foi possível tocar');
    await checkAxeAndScroll(page, 'aviso de falha');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTargets(page), 'aviso de falha').toEqual([]);
    await page.unroute('**/_serverFn/**');
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto(unravelUrl(id, 3));
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page.getByRole('heading', { name: 'Você chegou ao fim das 3 frases' })).toBeVisible();
    await checkAxeAndScroll(page, 'fim');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTargets(page), 'fim').toEqual([]);
  });

  test('variante sem frases e texto de uma frase só: axe e rolagem', async ({ page }) => {
    await login(page);
    const id = await createText(page, 'Duas variantes', { body: 'Só uma frase.' });
    await uploadAudio(page, id);
    await patchSentences('Duas variantes', 0, [{ translation: 'Só uma.', timing: [0, 1200] }]);
    await labelVariant('Duas variantes', 0, VARIANT);
    await addVariant('Duas variantes', 'Vazia');
    await removeSentences('Duas variantes', 1);

    await page.goto(unravelUrl(id));
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page.getByRole('heading', { name: 'Você chegou ao fim da única frase' })).toBeVisible();
    await checkAxeAndScroll(page, 'texto de uma frase');

    const [, second] = await variantIds('Duas variantes');
    await page.goto(unravelUrl(id, undefined, second));
    await expect(page.getByRole('heading', { name: 'Este texto ainda não tem frases' })).toBeVisible();
    await checkAxeAndScroll(page, 'variante sem frases');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTargets(page), 'variante sem frases').toEqual([]);
  });
});
