import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts, setWordStatuses } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl } from './support/study';
import { createText } from './support/texts';

const BODY =
  'I am Oliver Grant. I am a man and I am 31 years old. I am British. I am from Wales, so I am Welsh. I am a nurse.';
const CHUNK = '**/assets/vocabulary-block-*.js';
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

// O topo do que fecha a coluna, depois do vocabulário (ou no lugar dele): qualquer troca de altura acima o move.
const below = async (page: Page) => (await page.locator('aside > :last-child').boundingBox())?.y ?? 0;
const heading = (page: Page) => page.getByRole('heading', { name: 'Vocabulário' });
const shortcut = (page: Page) => page.getByRole('link', { name: /revisar triagem/ });
// Dois quadros depois de o arquivo chegar, o React já desenhou o que ele traz.
const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

const CASES = [
  { name: 'com palavras novas', body: BODY, status: 'new', card: true, link: true },
  { name: 'sem palavra nova', body: BODY, status: 'known', card: true, link: false },
  { name: 'só com ignoradas', body: BODY, status: 'ignored', card: true, link: false },
  { name: 'sem palavra nenhuma', body: '1 2 3. 4 5 6.', status: 'new', card: false, link: false },
] as const;

for (const { name, body, status, card, link } of CASES) {
  test(`texto ${name}: o vocabulário já vem na altura certa e nada se move`, async ({ page, consoleGuard }) => {
    // O pedaço que o teste derruba de propósito.
    consoleGuard.allow(/net::ERR_FAILED|vocabulary-block/);
    await login(page);
    const id = await createText(page, 'Oliver Grant', { body });
    await setWordStatuses(status);
    const ready = async () => {
      await expect(heading(page)).toHaveCount(card ? 1 : 0);
      await expect(shortcut(page)).toHaveCount(link ? 1 : 0);
      await expect(page.getByRole('status', { name: 'Carregando o vocabulário' })).toHaveCount(0);
    };
    for (const [width, height] of WIDTHS) {
      // biome-ignore lint/performance/noAwaitInLoops: uma largura de cada vez
      await page.setViewportSize({ width, height });
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(CHUNK, async (route) => {
        await gate;
        await route.continue();
      });
      await page.goto(detailUrl(id), { waitUntil: 'commit' });
      // Com o arquivo do bloco ainda preso: o que veio do servidor já é o definitivo.
      await ready();
      // Fonte que chega depois mudaria a altura sozinha.
      await page.evaluate(() => document.fonts.ready);
      const before = await below(page);
      const arrived = card ? page.waitForResponse(CHUNK) : undefined;
      release();
      await (await arrived)?.finished();
      await page.waitForLoadState('networkidle');
      await settle(page);
      await ready();
      expect(await below(page), `chegada em ${width} px`).toBeCloseTo(before, 0);
      await page.unroute(CHUNK);

      if (!card) continue;
      await page.route(CHUNK, (route) => route.abort());
      await page.goto(detailUrl(id), { waitUntil: 'networkidle' });
      await ready();
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(await below(page), `bloco que não baixou em ${width} px`).toBeCloseTo(before, 0);
      await page.unroute(CHUNK);
      // A rede volta: o bloco baixa sozinho, sem recarregar e sem mexer no desenho.
      const again = page.waitForResponse(CHUNK);
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await (await again).finished();
      await settle(page);
      expect(await below(page), `rede de volta em ${width} px`).toBeCloseTo(before, 0);
    }
  });
}
