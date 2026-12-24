import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countListens, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  audioState,
  colorsOff,
  counter,
  expectReady,
  loopBtn,
  playBtn,
  practiceUrl,
  sentenceBtn,
} from './support/practice';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async ({ page }) => colorsOff(page));
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;

// O áudio de seed tem 8,3 s: a passada inteira a 1,25× leva ~7 s.
async function open(page: Page, title: string) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, CLIPS);
  await page.goto(practiceUrl(id));
  await expectReady(page);
  return id;
}

const faster = (page: Page) => page.keyboard.press('+');

// A passada acabou: o áudio volta ao começo, parado, e o botão volta a "Tocar".
async function expectPassOver(page: Page) {
  await expect(playBtn(page)).toHaveAccessibleName('Tocar', { timeout: 20_000 });
  expect(await audioState(page)).toMatchObject({ paused: true, at: 0 });
}

test.describe('C-04: a passada vira escuta (áudio de verdade)', () => {
  test('tocar até o fim, a 1,25×, conta uma escuta: contador sobe, banco grava e volta ao começo', async ({ page }) => {
    await open(page, 'Escuta inteira');
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    await faster(page);
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expectPassOver(page);
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    await expect.poll(() => countListens('Escuta inteira'), { timeout: 10_000 }).toBe(1);
  });

  test('a 0,75× também conta (o áudio mais lento ainda é o áudio inteiro)', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 'Escuta lenta');
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await expect(page.getByRole('button', { name: 'Velocidade 0,75×' })).toBeVisible();
    await playBtn(page).click();
    await expectPassOver(page);
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    await expect.poll(() => countListens('Escuta lenta'), { timeout: 10_000 }).toBe(1);
  });

  test('pular quase tudo não conta: tocar só a última frase até o fim não vira escuta', async ({ page }) => {
    await open(page, 'Escuta pulada');
    await faster(page);
    await sentenceBtn(page, 4).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expectPassOver(page);
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    expect(await countListens('Escuta pulada')).toBe(0);
  });

  test('repetir a frase o tempo todo não conta; ligar o laço só no meio conta e a passada segue até o fim', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page, 'Escuta com laço');
    await faster(page);
    await sentenceBtn(page, 2).click();
    await loopBtn(page).click();
    // Duas voltas inteiras do laço (a frase 2 vai de 1,8 a 3,3 s).
    for (let round = 0; round < 2; round++) {
      // biome-ignore lint/performance/noAwaitInLoops: cada volta depende da anterior
      await expect
        .poll(async () => (await audioState(page)).at, { timeout: 8_000, intervals: [50] })
        .toBeGreaterThan(3);
      await expect.poll(async () => (await audioState(page)).at, { timeout: 8_000, intervals: [50] }).toBeLessThan(2.4);
    }
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    expect(await countListens('Escuta com laço')).toBe(0);

    // Desligado o laço, voltar ao começo e tocar tudo até o fim conta (D16).
    await loopBtn(page).click();
    await page.getByRole('button', { name: 'Frase anterior' }).click();
    await page.getByRole('button', { name: 'Frase anterior' }).click();
    await expect(sentenceBtn(page, 1)).toHaveAttribute('aria-current', 'true');
    await expectPassOver(page);
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
    await expect.poll(() => countListens('Escuta com laço'), { timeout: 10_000 }).toBe(1);
  });
});

test.describe('C-09: aba escondida', () => {
  test('com a página escondida e sem nenhum quadro de animação o áudio segue e a passada conta', async ({ page }) => {
    // O Chromium sem janela nunca esconde a aba de verdade; o que a esconde tira é o laço de quadros. Aqui nenhum
    // quadro é entregue depois que a página "esconde" (como na tela bloqueada): quem conta a passada é o elemento de áudio.
    await page.addInitScript(() => {
      const w = window as unknown as { __hidden: boolean };
      w.__hidden = false;
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        if (!w.__hidden) return original(callback);
        return 0;
      };
    });
    await open(page, 'Escuta escondida');
    await faster(page);
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    // Esconde a página como o navegador faz ao bloquear a tela: a propriedade e o evento.
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = true;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await audioState(page)).paused, { timeout: 2_000 }).toBe(false);
    await expect.poll(() => countListens('Escuta escondida'), { timeout: 20_000 }).toBe(1);
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(counter(page)).toHaveText(/^1\s*escuta/);
  });
});

test.describe('C-11 e C-12: outra conta, texto falhando e demorando', () => {
  test('o texto de outra conta é "não encontrado", sem nenhum dado dele', async ({ page, browser, baseURL }) => {
    await removeSecondUser();
    createSecondUser();
    try {
      const id = await open(page, 'Praticar segredo');
      const context = await browser.newContext({
        baseURL: baseURL ?? '',
        locale: 'pt-BR',
        extraHTTPHeaders: { 'x-forwarded-for': '10.250.250.8' },
      });
      try {
        const other = await context.newPage();
        await other.goto('/login');
        await other.getByLabel('E-mail').fill(SECOND_USER.email);
        await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
        await other.getByRole('button', { name: 'Entrar' }).click();
        await other.waitForURL((url) => !url.pathname.startsWith('/login'));
        await other.goto(practiceUrl(id));
        await expect(other.getByText('Texto não encontrado')).toBeVisible();
        await expect(other.getByText('Praticar segredo')).toHaveCount(0);
        await expect(playBtn(other)).toHaveCount(0);
      } finally {
        await context.close();
      }
    } finally {
      await removeSecondUser();
    }
  });

  // Do Desvendar para o Praticar pelo seletor de modos (o Detalhe só ganha o link na T08): a primeira chamada da
  // navegação é a da sessão (beforeLoad); a seguinte é a do texto.
  async function goToPractice(page: Page, title: string, behave: (calls: number) => 'pass' | 'fail' | 'wait') {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, title, CLIPS);
    await page.goto(`/textos/${id}/desvendar`);
    await expect(page.getByRole('navigation', { name: 'Modo' })).toBeVisible();
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      const what = behave(calls);
      if (what === 'fail') return route.abort('failed');
      if (what === 'wait') await gate;
      return route.continue().catch(() => undefined);
    });
    await page.getByRole('navigation', { name: 'Modo' }).getByRole('link', { name: 'Praticar' }).click();
    return { release, unroute: () => page.unroute('**/_serverFn/**') };
  }

  test('o texto falhando: aviso com "Tentar de novo" que funciona, nunca tela vazia', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    const { unroute } = await goToPractice(page, 'Praticar que falha', (calls) => (calls === 1 ? 'pass' : 'fail'));
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('main')).not.toBeEmpty();
    await unroute();
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expectReady(page);
    await expect(sentenceBtn(page, 1)).toBeVisible();
  });

  test('o texto demorando: o formato da tela ocupa o lugar e, ao chegar, o texto aparece', async ({ page }) => {
    const { release } = await goToPractice(page, 'Praticar que demora', (calls) => (calls === 1 ? 'pass' : 'wait'));
    const loading = page.getByRole('status', { name: 'Carregando o texto' });
    await expect(loading).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    release();
    await expectReady(page);
    await expect(loading).toHaveCount(0);
  });
});
