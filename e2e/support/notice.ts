import type { Locator, Page } from '@playwright/test';

// Só as filas do aparelho não cabem: o resto do app grava como sempre.
export const fillQueueStorage = (page: Page) =>
  page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(key: string, value: string) {
      if (key.startsWith('tea.')) throw new DOMException('cheio', 'QuotaExceededError');
      original.call(this, key, value);
    };
  });

export const storageNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'O armazenamento do navegador está cheio.' });

export const boxes = (locators: Locator[]) => Promise.all(locators.map((locator) => locator.boundingBox()));

// Os botões que o aviso tampa, no todo ou em parte.
export async function buttonsUnder(page: Page, notice: Locator) {
  const area = await notice.boundingBox();
  if (!area) throw new Error('aviso sem caixa');
  const covered: string[] = [];
  for (const button of await page.getByRole('button').all()) {
    // biome-ignore lint/performance/noAwaitInLoops: um botão por vez
    const box = await button.boundingBox();
    if (!box) continue;
    const apart =
      box.x + box.width <= area.x ||
      area.x + area.width <= box.x ||
      box.y + box.height <= area.y ||
      area.y + area.height <= box.y;
    if (!apart) covered.push((await button.getAttribute('aria-label')) ?? (await button.textContent()) ?? '');
  }
  return covered;
}
