import type { Page } from '@playwright/test';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioSeconds, enterMarking, mainButton, prepare, waitAudio } from './support/marking';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// O contador do cabeçalho no celular é só "N/total".
const header = (page: Page, marked: number) =>
  expect(page.getByText(`${marked}/4`, { exact: true }).locator('visible=true')).toBeVisible();

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('C-14: marcar por toque no celular', () => {
  test('vale o instante em que o dedo desce, não o em que solta; Voltar sai sem perder as marcas', async ({
    page,
    context,
  }) => {
    await prepare(page, 'Toque');
    await enterMarking(page);
    await page.getByRole('button', { name: '1×' }).tap();

    // Tela cheia, sem a barra de baixo, sem rolagem horizontal; botão de 80 px e alvos de 44 px.
    await expect(page.getByRole('navigation', { name: 'Barra inferior' })).toHaveCount(0);
    expect(await noHorizontalScroll(page)).toBe(true);
    const box = await mainButton(page).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(80);
    for (const name of ['Voltar ao passo 3', 'Desfazer', 'Recomeçar', '0,75×', '1×']) {
      // biome-ignore lint/performance/noAwaitInLoops: são poucos alvos, um de cada vez
      const target = await page.getByRole('button', { name }).boundingBox();
      expect(target?.height, name).toBeGreaterThanOrEqual(44);
      expect(target?.width, name).toBeGreaterThanOrEqual(44);
    }

    await page.evaluate(() => {
      const el = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
      const down: { t: number; rate: number }[] = [];
      (window as unknown as { __down: typeof down }).__down = down;
      window.addEventListener(
        'pointerdown',
        (event) => {
          if ((event.target as HTMLElement).closest('#mark-main'))
            down.push({ t: el?.currentTime ?? 0, rate: el?.playbackRate ?? 1 });
        },
        true,
      );
    });
    await mainButton(page).tap(); // começa
    await waitAudio(page, 1.3);

    // O dedo desce e fica: a marca já valeu. Só depois ele solta.
    const cdp = await context.newCDPSession(page);
    const target = await mainButton(page).boundingBox();
    const point = { x: (target?.x ?? 0) + (target?.width ?? 0) / 2, y: (target?.y ?? 0) + (target?.height ?? 0) / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await header(page, 1);
    // O dedo fica 700 ms na tela: é o que separa o instante da descida do da soltura.
    await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await header(page, 1);

    await waitAudio(page, 3.7);
    await mainButton(page).tap();
    await header(page, 2);

    await page.getByRole('button', { name: 'Voltar ao passo 3' }).tap();
    await expect(page).not.toHaveURL(/modo=marcar/);
    await expect(page.getByText('2/4 frases marcadas').locator('visible=true')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Mudanças não salvas' })).toBeVisible();
    await page.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await expect(page.getByRole('status').filter({ hasText: 'Salvo' })).toBeVisible();

    const taps = await page.evaluate(() => (window as unknown as { __down: { t: number; rate: number }[] }).__down);
    // Os toques que marcaram: o segundo e o terceiro (o primeiro começou).
    const times = await readTimings('Toque');
    const drift = taps.slice(1, 3).map((tap, index) => (times[index]?.[1] ?? 0) - (tap.t * 1000 - 150 * tap.rate));
    // biome-ignore lint/suspicious/noConsole: a medição vai para o tasks.md
    console.log(`C-14 desvio por marca (ms): ${drift.map((value) => value.toFixed(1)).join(', ')}`);
    for (const value of drift) expect(Math.abs(value)).toBeLessThanOrEqual(100);
    // Ao sair da marcação o áudio fica pausado e volta ao começo (o teste saiu com ele bem adiante, perto de 3,7 s).
    expect(await page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.paused)).toBe(
      true,
    );
    expect(await audioSeconds(page)).toBe(0);
  });
});

test.describe('C-19: mini-player no celular', () => {
  test('some enquanto se marca e volta ao sair, com o áudio pausado no começo', async ({ page }) => {
    const id = await prepare(page, 'Mini celular');
    await page.getByRole('group', { name: 'Áudio da variante' }).getByRole('button', { name: 'Tocar' }).tap();
    await waitAudio(page, 0.5);
    await page.goto('/textos');
    await expect(page.getByRole('region', { name: 'Player' })).toBeVisible();
    await page.goto(`/textos/${id}/editar?passo=3`);
    await enterMarking(page);
    await expect(page.getByRole('region', { name: 'Player' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).tap();
    await page.goto('/textos');
    const mini = page.getByRole('region', { name: 'Player' });
    await expect(mini).toBeVisible();
    await expect(mini.getByRole('button', { name: 'Tocar' })).toBeVisible();
  });
});
