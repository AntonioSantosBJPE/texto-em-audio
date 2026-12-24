import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import {
  audioState,
  colorsOff,
  expectReady,
  loopBtn,
  modes,
  playBtn,
  practiceUrl,
  sentenceBtn,
  speedBtn,
} from './support/practice';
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

// Texto de quatro frases com áudio e marcas; o console é vigiado (CSP de verdade) em todo teste pelo `fixtures`.
async function open(page: Page, title: string) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, CLIPS);
  await page.goto(practiceUrl(id));
  await expectReady(page);
  return id;
}

test.describe('C-05: karaokê, clique e barra', () => {
  test('o texto aparece em frases clicáveis; clicar pula para o início da frase e toca, e ela acende', async ({
    page,
  }) => {
    await open(page, 'Praticar clique');
    await expect(sentenceBtn(page, 3)).toHaveText('Frase 3.');
    await sentenceBtn(page, 3).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(sentenceBtn(page, 3)).toHaveAttribute('aria-current', 'true');
    const { at, paused } = await audioState(page);
    expect(paused).toBe(false);
    // A frase 3 começa em 4,2 s.
    expect(at).toBeGreaterThanOrEqual(4.1);
  });

  test('a frase acesa acompanha o áudio até a seguinte', async ({ page }) => {
    await open(page, 'Praticar karaokê');
    await sentenceBtn(page, 3).click();
    await expect(sentenceBtn(page, 3)).toHaveAttribute('aria-current', 'true');
    // A frase 4 começa em 6,3 s: depois de ~2 s tocando ela acende e a 3 apaga.
    await expect(sentenceBtn(page, 4)).toHaveAttribute('aria-current', 'true', { timeout: 10_000 });
    await expect(sentenceBtn(page, 3)).not.toHaveAttribute('aria-current', 'true');
  });

  test('a barra de frases pula e toca', async ({ page }) => {
    await open(page, 'Praticar barra');
    await page.locator('[data-track="1"]').click();
    await expect(sentenceBtn(page, 2)).toHaveAttribute('aria-current', 'true');
    expect((await audioState(page)).paused).toBe(false);
  });
});

test.describe('C-06: repetir a frase', () => {
  test('repete a frase 2 sem passar para a 3; desligar segue o texto', async ({ page }) => {
    await open(page, 'Praticar laço');
    await sentenceBtn(page, 2).click();
    await loopBtn(page).click();
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(sentenceBtn(page, 2)).toHaveAttribute('data-loop', '');
    // A frase 2 vai de 1,8 a 3,3 s. Em 4 s de relógio ela já voltou ao começo mais de uma vez e nunca chegou à 3.
    await expect.poll(async () => (await audioState(page)).at, { timeout: 8_000, intervals: [100] }).toBeLessThan(2.2);
    await expect
      .poll(async () => (await audioState(page)).at, { timeout: 8_000, intervals: [100] })
      .toBeGreaterThan(3.0);
    expect((await audioState(page)).at).toBeLessThanOrEqual(3.5);
    await expect(sentenceBtn(page, 3)).not.toHaveAttribute('aria-current', 'true');
    await loopBtn(page).click();
    await expect(sentenceBtn(page, 3)).toHaveAttribute('aria-current', 'true', { timeout: 10_000 });
  });

  test('"Frase anterior" e "Próxima frase" levam o laço', async ({ page }) => {
    await open(page, 'Praticar laço setas');
    await sentenceBtn(page, 2).click();
    await loopBtn(page).click();
    await page.getByRole('button', { name: 'Próxima frase' }).click();
    await expect(sentenceBtn(page, 3)).toHaveAttribute('data-loop', '');
    await page.getByRole('button', { name: 'Frase anterior' }).click();
    await expect(sentenceBtn(page, 2)).toHaveAttribute('data-loop', '');
  });
});

test.describe('C-07: velocidade', () => {
  test('entra a 1×, `-` e `+` andam e param nos limites; o tom é preservado', async ({ page }) => {
    await open(page, 'Praticar velocidade');
    expect(await audioState(page)).toMatchObject({ rate: 1, pitch: true });
    await page.keyboard.press('-');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 0,9×');
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 0,5×');
    expect((await audioState(page)).rate).toBe(0.5);
    await page.keyboard.press('+');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 0,75×');
    await speedBtn(page).click();
    await page.getByRole('menuitemradio', { name: '1,25×' }).click();
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 1,25×');
    expect((await audioState(page)).rate).toBe(1.25);
    await page.keyboard.press('+');
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 1,25×');
  });
});

test.describe('C-08: teclado com o foco de verdade', () => {
  test('espaço toca e pausa com o foco em vários botões; com a lista aberta as teclas não valem', async ({ page }) => {
    await open(page, 'Praticar teclado');
    await loopBtn(page).focus();
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    // O espaço não apertou o botão focado.
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(loopBtn(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Tocar');
    await speedBtn(page).focus();
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await page.keyboard.press('Space');
    await expect(playBtn(page)).toHaveAccessibleName('Tocar');

    await speedBtn(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('r');
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await page.keyboard.press('r');
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test('Ctrl, Alt e Meta com as teclas não fazem nada; as setas trocam de frase', async ({ page }) => {
    await open(page, 'Praticar modificadoras');
    for (const combo of ['Control+r', 'Alt+r', 'Meta+r', 'Control+ArrowRight']) {
      // biome-ignore lint/performance/noAwaitInLoops: uma combinação de cada vez
      await page.keyboard.press(combo);
    }
    await expect(loopBtn(page)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('r');
    await expect(sentenceBtn(page, 1)).toHaveAttribute('data-loop', '');
    await page.keyboard.press('ArrowRight');
    await expect(sentenceBtn(page, 2)).toHaveAttribute('data-loop', '');
    await page.keyboard.press('ArrowLeft');
    await expect(sentenceBtn(page, 1)).toHaveAttribute('data-loop', '');
  });
});

test.describe('C-10: modos e saída', () => {
  test('o seletor troca para o Desvendar e volta, e sair tocando para o som', async ({ page }) => {
    const id = await open(page, 'Praticar modos');
    await expect(modes(page).getByRole('link', { name: 'Praticar' })).toHaveAttribute('aria-current', 'page');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await modes(page).getByRole('link', { name: 'Desvendar' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/desvendar`));
    await expect(modes(page).getByRole('link', { name: 'Desvendar' })).toHaveAttribute('aria-current', 'page');
    expect((await audioState(page)).paused).toBe(true);
    await modes(page).getByRole('link', { name: 'Praticar' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/praticar`));
    await expectReady(page);
    // Voltar sai da tela para o Detalhe, não refaz os modos.
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  });

  test('no computador o seletor fica centralizado no topo, igual nas duas telas', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, 'Praticar centralizado');
    const centerOffset = async () => {
      const box = await modes(page).boundingBox();
      return Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - 640);
    };
    expect(await centerOffset()).toBeLessThan(2);
    await modes(page).getByRole('link', { name: 'Desvendar' }).click();
    await expect(modes(page).getByRole('link', { name: 'Desvendar' })).toHaveAttribute('aria-current', 'page');
    expect(await centerOffset()).toBeLessThan(2);
  });
});
