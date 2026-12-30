import type { Page } from '@playwright/test';
import { animationsSettled, axeViolations } from './support/axe';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { savedCount } from './support/marking';
import {
  AUDIO_END_MS,
  LOPSIDED,
  prepareSuggestion,
  readyNotice,
  SPEECH_STARTS_MS,
  suggestButton,
} from './support/suggestion';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const rows = (page: Page) => page.locator('[data-row]');
const chips = (page: Page) => rows(page).getByText('Conferir', { exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Salvar', exact: true });

test('C-04: sugerir, salvar e recarregar mostra os tempos e o texto deixa de estar incompleto', async ({ page }) => {
  await prepareSuggestion(page, 'Sugerida');
  await suggestButton(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sugestão pronta: 4 frases ganharam tempo.' })).toHaveCount(
    1,
  );
  await expect(readyNotice(page)).toBeFocused();
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(page.getByRole('status').filter({ hasText: /^Salvo$/ })).toHaveCount(1);

  const saved = await readTimings('Sugerida');
  expect(saved).toHaveLength(4);
  for (const [index, [start, end]] of saved.entries()) {
    const nextStart = SPEECH_STARTS_MS[index + 1] ?? AUDIO_END_MS;
    expect(Math.abs((start ?? -1000) - (SPEECH_STARTS_MS[index] ?? 0)), `início ${index + 1}`).toBeLessThanOrEqual(100);
    expect(Math.abs((end ?? -1000) - nextStart), `fim ${index + 1}`).toBeLessThanOrEqual(100);
  }

  await page.reload();
  await savedCount(page, 4);
  await expect(suggestButton(page)).toHaveCount(0);
  await page.goto('/textos');
  const card = page.getByRole('listitem').filter({ hasText: 'Sugerida' });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText('Incompleto');
});

test('C-08: "Próxima para conferir" leva o foco e ouvir o trecho até o fim tira a marca', async ({ page }) => {
  await prepareSuggestion(page, 'A conferir', LOPSIDED);
  await suggestButton(page).click();
  await expect(page.getByRole('status').filter({ hasText: /pedem? conferência/ })).toHaveCount(1);
  const doubts = await chips(page).count();
  expect(doubts).toBeGreaterThan(0);
  const announced = await page.getByRole('status').allTextContents();

  for (let left = doubts; left > 0; left--) {
    // biome-ignore lint/performance/noAwaitInLoops: uma frase conferida de cada vez
    await page.getByRole('button', { name: 'Próxima para conferir' }).click();
    const line = rows(page)
      .filter({ has: page.getByText('Conferir', { exact: true }) })
      .getByRole('button')
      .and(page.locator('[aria-expanded="true"]'));
    await expect(line).toBeFocused();
    await page.getByRole('button', { name: 'Ouvir trecho' }).click();
    await expect(chips(page)).toHaveCount(left - 1, { timeout: 15_000 });
  }
  await expect(page.getByText('Tudo conferido.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Próxima para conferir' })).toHaveCount(0);
  // Os totais mudam sem novo anúncio.
  expect(await page.getByRole('status').allTextContents()).toEqual(announced);
  await expect(page.getByText(/Salve para guardar os tempos\./)).toBeVisible();
  await save(page).click();
  await expect(page.getByText(/Salve para guardar os tempos\./)).toHaveCount(0);
  await expect(page.getByText('Tudo conferido.')).toBeVisible();
});

async function expectTouchAndScroll(page: Page, label: string) {
  await animationsSettled(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label}: rolagem horizontal`).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], label, [role=button]')]
      .filter((node) => node.checkVisibility() && !node.closest('.sr-only'))
      .map((node) => {
        const box = node.getBoundingClientRect();
        const name = node.getAttribute('aria-label') ?? node.textContent?.trim().slice(0, 30) ?? '';
        return { name, h: Math.round(box.height), w: Math.round(box.width) };
      })
      .filter((item) => item.h > 0 && (item.h < 44 || item.w < 44)),
  );
  expect(small, `${label}: alvos abaixo de 44 px`).toEqual([]);
}

test('C-09: axe, 44 px e sem rolagem com o aviso e as marcas, nos dois temas e larguras', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await context.addCookies([{ name: 'theme', value: 'light', url: baseURL ?? '' }]);
  // Sair com mudanças não salvas pergunta; aqui só interessa a tela.
  page.on('dialog', (dialog) => void dialog.accept());
  await prepareSuggestion(page, 'Axe sugerida', LOPSIDED);
  await suggestButton(page).click();
  await expect(chips(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Próxima para conferir' }).click();
  await expect(page.getByRole('button', { name: 'Ouvir trecho' })).toBeVisible();

  for (const size of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    for (const theme of ['light', 'dark']) {
      const where = `${theme}, ${size.width}`;
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, medido combinação por combinação
      await page.setViewportSize(size);
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
      expect(await axeViolations(page), where).toEqual([]);
      // O alvo de 44 px é de toque: vale no celular, como nos outros e2e de marcação.
      if (size.width === 390) await expectTouchAndScroll(page, where);
    }
  }
});
