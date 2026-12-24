import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl } from './support/study';
import { createText } from './support/texts';

const BODY =
  'I am Oliver Grant. I am a man and I am 31 years old. I am British. I am from Wales, so I am Welsh. I am a nurse.';
const CHUNK = '**/assets/vocabulary-block-*.js';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// O topo do que vem logo depois do vocabulário (os números do texto).
const below = async (page: Page) => (await page.locator('aside > :nth-child(3)').boundingBox())?.y ?? 0;
const block = (page: Page) => page.getByRole('link', { name: /revisar triagem/ });

test('o lugar do vocabulário fica reservado: o que está abaixo não se move quando o bloco chega ou falha', async ({
  page,
  consoleGuard,
}) => {
  // O pedaço que o teste derruba de propósito.
  consoleGuard.allow(/net::ERR_FAILED|vocabulary-block/);
  await login(page);
  const id = await createText(page, 'Oliver Grant', { body: BODY });
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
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
    await expect(page.getByRole('status', { name: 'Carregando o vocabulário' })).toBeVisible();
    const before = await below(page);
    release();
    await expect(block(page)).toBeVisible();
    expect(await below(page), `chegada em ${width} px`).toBeCloseTo(before, 0);
    await page.unroute(CHUNK);

    await page.route(CHUNK, (route) => route.abort());
    await page.goto(detailUrl(id), { waitUntil: 'commit' });
    await expect(page.getByRole('alert').filter({ hasText: 'vocabulário' })).toBeVisible();
    expect(await below(page), `falha em ${width} px`).toBeCloseTo(before, 0);
    await page.unroute(CHUNK);
    // A rede volta: o bloco baixa sozinho, sem recarregar.
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(block(page)).toBeVisible();
  }
});
