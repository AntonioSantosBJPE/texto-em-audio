import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { expectDetail } from './support/study';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const stepButton = (page: Page, n: 1 | 2 | 3) =>
  page.getByRole('button', { name: n === 1 ? /^Texto e frases/ : n === 2 ? /^Traduções e notas/ : /^Áudio/ });
const title = (page: Page) => page.getByRole('textbox', { name: 'Título' });
const STEP3_URL = /\/textos\/[0-9a-f-]{36}\/editar\?passo=3$/;

test.describe('C-13: ?passo=3', () => {
  test('abre direto, recarrega no mesmo lugar e, com valor inválido, abre o passo 1', async ({ page }) => {
    await login(page);
    const id = await createText(page, 'Áudio na URL');
    await page.goto(`/textos/${id}/editar?passo=3`);
    await expect(stepButton(page, 3)).toHaveAttribute('aria-current', 'step');
    await page.reload();
    await expect(stepButton(page, 3)).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('heading', { level: 1, name: 'Áudio na URL' })).toBeVisible();
    for (const invalid of ['1', '4', 'abc']) {
      // biome-ignore lint/performance/noAwaitInLoops: navegações em série na mesma página
      await page.goto(`/textos/${id}/editar?passo=${invalid}`);
      await expect(stepButton(page, 1)).toHaveAttribute('aria-current', 'step');
    }
  });

  test('texto novo não chega ao passo 3 antes do primeiro Salvar', async ({ page }) => {
    await login(page);
    await page.goto('/textos/novo');
    await expect(stepButton(page, 3)).toBeDisabled();
    await expect(stepButton(page, 3)).toContainText('salve antes');
    await title(page).fill('Ainda não salvo');
    await page.getByRole('textbox', { name: 'Texto completo' }).fill('One. Two.');
    await page.getByRole('button', { name: 'Dividir em frases' }).click();
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(stepButton(page, 3)).toBeEnabled();
  });
});

test.describe('C-12: "Próximo: áudio" e "Concluir"', () => {
  test('o passo 2 leva ao 3 e "Concluir" abre o Detalhe sem perguntar', async ({ page }) => {
    await login(page);
    await createText(page, 'Do passo 2 ao 3');
    await stepButton(page, 2).click();
    await title(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Próximo: áudio/ }).click();
    await expect(page).toHaveURL(STEP3_URL);
    await expect(stepButton(page, 3)).toHaveAttribute('aria-current', 'step');
    await page.getByRole('button', { name: 'Concluir' }).click();
    // Texto novo desta sessão do editor passa pela triagem (2.2, D16), que se pode deixar para depois.
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}\/vocabulario$/);
    await page.getByRole('button', { name: 'Deixar para depois' }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await expectDetail(page, 'Do passo 2 ao 3');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('"Concluir" com mudanças não salvas salva e volta; o texto fica gravado', async ({ page }) => {
    await login(page);
    const id = await createText(page, 'Concluir salvando');
    await page.goto(`/textos/${id}/editar`);
    await title(page).fill('Concluir salvando II');
    await stepButton(page, 3).click();
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
    await expectDetail(page, 'Concluir salvando II');
  });
});
