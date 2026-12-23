import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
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

// O popup de saída fica no DOM só durante a animação: ler depois, pelo Playwright, seria corrida. O observador lê a
// animação computada no instante em que o Base UI marca a peça como aberta ou fechada.
const RECORD_POPUP_ANIMATIONS = () => {
  const seen: Record<string, string> = {};
  (window as unknown as { __popupAnimations: Record<string, string> }).__popupAnimations = seen;
  const read = (node: Element) => {
    const slot = node.getAttribute('data-slot');
    const state = node.hasAttribute('data-open') ? 'open' : node.hasAttribute('data-closed') ? 'closed' : null;
    if (slot === null || state === null || !slot.endsWith('-content') || !node.isConnected) return;
    seen[`${slot} ${state}`] = getComputedStyle(node).animationName;
  };
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') read(record.target as Element);
      for (const added of record.addedNodes) {
        if (!(added instanceof Element)) continue;
        read(added);
        for (const node of added.querySelectorAll('[data-slot]')) read(node);
      }
    }
  }).observe(document, { subtree: true, childList: true, attributeFilter: ['data-open', 'data-closed'] });
};

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { __popupAnimations: Record<string, string> }).__popupAnimations);

for (const [motion, enter, exit] of [
  ['no-preference', 'enter', 'exit'],
  ['reduce', 'none', 'none'],
] as const) {
  test(`C-05: diálogo, menu, seletor e dica ao abrir e fechar (movimento: ${motion})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(RECORD_POPUP_ANIMATIONS);
    await login(page);
    const id = await createText(page, 'Animado');

    await page.goto(`/textos/${id}/editar`);
    await page.getByRole('button', { name: 'Nova variante' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await recorded(page)).toEqual({ 'dialog-content open': enter, 'dialog-content closed': exit });

    await page.goto('/textos');
    await page.getByLabel('Ações do texto Animado').click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await recorded(page)).toEqual({ 'dropdown-menu-content open': enter, 'dropdown-menu-content closed': exit });

    await page.goto('/ajustes');
    await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);

    const tooltip = page.locator('[data-slot="tooltip-content"]');
    await page.getByRole('button', { name: 'Recolher menu' }).click();
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Textos' }).hover();
    await expect(tooltip).toBeVisible();
    await page.mouse.move(640, 400);
    await expect(tooltip).toHaveCount(0);

    expect(await recorded(page)).toEqual({
      'select-content open': enter,
      'select-content closed': exit,
      'tooltip-content open': enter,
      'tooltip-content closed': exit,
    });
  });
}
