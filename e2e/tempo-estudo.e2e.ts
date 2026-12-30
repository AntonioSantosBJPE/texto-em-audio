import { setTimeout } from 'node:timers/promises';
import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { readStudySessions, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makeText } from './support/study';
import { expectSentence, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Abre o Desvendar e interage uma vez (toque na página), com o relógio da página nas mãos do teste.
async function study(page: Page, title: string) {
  await page.clock.install();
  await login(page);
  const { id } = await makeText(page, title, { sentences: 3 });
  await page.goto(unravelUrl(id));
  await expectSentence(page, 1);
  await page.mouse.click(5, 5);
}

// Passa `ms` na data da página sem disparar nenhum temporizador (nem a batida de 30 s).
async function skipTime(page: Page, ms: number) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(now + ms);
}

const queued = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('tea.study-queue.v1.'))
      .flatMap((key) => JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[]),
  );

test.describe('C-03: fechar a aba', () => {
  test('40 s de estudo e a aba fechada antes da batida: o último envio sobrevive e a sessão está no banco', async ({
    page,
  }) => {
    await study(page, 'Tempo fechar aba');
    expect(await readStudySessions()).toEqual([]);
    await skipTime(page, 40_000);
    await page.close();

    await expect.poll(async () => (await readStudySessions()).length).toBe(1);
    const [session] = await readStudySessions();
    expect(session?.title).toBe('Tempo fechar aba');
    expect(session?.mode).toBe('unravel');
    expect(session?.activeSeconds).toBeGreaterThanOrEqual(39);
    expect(session?.activeSeconds).toBeLessThanOrEqual(41);
  });

  test('o envio de pagehide sai com keepalive (é ele que sobrevive ao descarregar a página)', async ({ page }) => {
    // Fechar a aba de verdade não distingue: o Chromium ainda entrega o `fetch` que já saiu. A marca está na chamada.
    await page.addInitScript(() => {
      const calls: { url: string; keepalive: boolean | undefined }[] = [];
      (window as unknown as { __calls: typeof calls }).__calls = calls;
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        calls.push({ url: String(input instanceof Request ? input.url : input), keepalive: init?.keepalive });
        return original(input, init);
      };
    });
    await study(page, 'Tempo keepalive');
    await skipTime(page, 40_000);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await expect.poll(async () => (await readStudySessions()).length).toBe(1);
    const sent = await page.evaluate(() =>
      (window as unknown as { __calls: { url: string; keepalive?: boolean }[] }).__calls.filter((call) =>
        call.url.includes('/_serverFn/'),
      ),
    );
    expect(sent.at(-1)?.keepalive).toBe(true);
  });

  test('abaixo de 30 s nada é gravado (C-05)', async ({ page }) => {
    await study(page, 'Tempo curto');
    await skipTime(page, 20_000);
    await page.close();
    // Com a aba fechada não há sinal a esperar, e conferir já passaria antes de o envio chegar. O de 40 s chega em bem
    // menos que isto.
    await setTimeout(2000);
    expect(await readStudySessions()).toEqual([]);
  });
});

test.describe('C-04: rede fora', () => {
  test('a batida que falha fica na fila e, ao voltar a rede, a sessão chega uma vez só', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(/ERR_INTERNET_DISCONNECTED/);
    await study(page, 'Tempo sem rede');
    await context.setOffline(true);
    // A batida de 30 s corre desde a montagem, antes do toque: a primeira ainda não tem 30 s ativos; a segunda (60 s) tem.
    await page.clock.runFor(61_000);
    await expect.poll(async () => (await queued(page)).length).toBe(1);
    expect(await readStudySessions()).toEqual([]);

    await context.setOffline(false);
    await expect.poll(async () => (await readStudySessions()).length).toBe(1);
    await expect.poll(async () => (await queued(page)).length).toBe(0);
    const sessions = await readStudySessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.activeSeconds).toBeGreaterThanOrEqual(30);
  });
});
