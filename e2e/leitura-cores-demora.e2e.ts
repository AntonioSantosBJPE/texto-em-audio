import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { lockWords, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { practiceUrl } from './support/practice';
import { patchSentences, uploadAudio } from './support/study';
import { createText } from './support/texts';
import { unravelUrl } from './support/unravel';

const BODY =
  'I am Oliver Grant. I am a man and I am 31 years old. I am British. I am from Wales, so I am Welsh. I am a nurse.';
const WIDTHS = [
  [320, 640],
  [390, 844],
  [1280, 800],
] as const;

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Onde está cada trecho na tela, com ou sem as cores (que trocam os elementos, não o desenho); e o topo do botão de passo (Desvendar)
// ou de tocar (Praticar).
const places = (page: Page, parts: string[]) =>
  page.evaluate((wanted) => {
    const found = wanted.map((part) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const at = node.textContent?.indexOf(part) ?? -1;
        if (at < 0 || node.parentElement?.closest('.sr-only, aside, header, dialog')) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + part.length);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0) return [part, Math.round(rect.x), Math.round(rect.y)];
      }
      return [part, null, null];
    });
    const next = [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('Próxima'));
    const control = next ?? document.querySelector('[data-play]');
    return control === null ? found : [...found, ['controle', 0, Math.round(control.getBoundingClientRect().y)]];
  }, parts);

async function makeStudyText(page: Page) {
  await login(page);
  const id = await createText(page, 'Oliver Grant', { body: BODY });
  await uploadAudio(page, id);
  await patchSentences(
    'Oliver Grant',
    0,
    Array.from({ length: 5 }, (_, index) => ({ timing: [index * 1200, index * 1200 + 1100], translation: 'Eu sou.' })),
  );
  return id;
}

const SCREENS = [
  { name: 'Praticar', url: practiceUrl, parts: ['Oliver', 'Welsh', 'nurse'] },
  { name: 'Desvendar', url: unravelUrl, parts: ['Oliver', 'Grant'] },
] as const;

for (const { name, url, parts } of SCREENS) {
  test(`${name}: palavras que demoram não seguram a tela, e as cores chegam sem mover o texto`, async ({ page }) => {
    const id = await makeStudyText(page);
    for (const [width, height] of WIDTHS) {
      // biome-ignore lint/performance/noAwaitInLoops: uma largura de cada vez
      await page.setViewportSize({ width, height });
      const release = await lockWords();
      try {
        await page.goto(url(id), { waitUntil: 'commit' });
        await expect(page.getByText('Oliver').first()).toBeVisible({ timeout: 4000 });
        await page.waitForLoadState('load');
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('[data-word]')).toHaveCount(0);
        const before = await places(page, [...parts]);
        await release();
        await expect(page.locator('[data-word]').first()).toBeVisible();
        expect(await places(page, [...parts]), `${width} px`).toEqual(before);
      } finally {
        await release().catch(() => {});
      }
    }
  });

  test(`${name}: palavras que falham não impedem de estudar nem movem o texto`, async ({ page, consoleGuard }) => {
    // Os pedidos que o teste derruba de propósito.
    consoleGuard.allow(/net::ERR_FAILED|Failed to fetch/);
    const id = await makeStudyText(page);
    for (const [width, height] of WIDTHS) {
      // biome-ignore lint/performance/noAwaitInLoops: uma largura de cada vez
      await page.setViewportSize({ width, height });
      const release = await lockWords();
      try {
        // Com o texto vindo do servidor, a leitura que o navegador ainda faz é a das palavras (GET). Só ela cai: o pedido do
        // áudio (POST) derrubado junto traria o aviso dele, acima do texto e em outro momento. E só cai depois da medida: a
        // falha é imediata, e sem segurar o pedido o "antes" já podia ser o "depois".
        let fail = () => {};
        const held = new Promise<void>((resolve) => {
          fail = resolve;
        });
        await page.route('**/_serverFn/**', async (route) => {
          if (route.request().method() !== 'GET') return route.continue();
          await held;
          await route.abort();
        });
        await page.goto(url(id));
        await page.evaluate(() => document.fonts.ready);
        const notice = page.getByRole('alert').filter({ hasText: 'cores das palavras' });
        await expect(page.locator('[data-play], [data-listen]').first()).toBeEnabled();
        await expect(notice).toHaveCount(0);
        const before = await places(page, [...parts]);
        fail();
        await expect(notice).toBeVisible();
        expect(await places(page, [...parts]), `${width} px`).toEqual(before);
      } finally {
        await page.unroute('**/_serverFn/**');
        await release().catch(() => {});
      }
    }
  });
}
