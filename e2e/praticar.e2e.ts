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
import { patchSentences } from './support/study';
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

const toggleTranslation = (page: Page) => page.getByRole('button', { name: /^(Mostrar|Esconder) tradução$/ });
const strip = (page: Page) => page.getByRole('region', { name: 'Tradução da frase' });
// Curta (1 linha), longa (4 ou mais linhas no celular), curta e sem tradução.
const LONG = 'Uma tradução bem comprida que precisa de várias linhas para caber na faixa estreita do celular. '.repeat(
  4,
);
const TRANSLATIONS = ['Primeira tradução.', LONG.trim(), 'Terceira tradução.', ''];

async function openTranslated(page: Page, title: string) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, CLIPS);
  await patchSentences(
    title,
    0,
    TRANSLATIONS.map((translation) => ({ translation })),
  );
  await page.goto(practiceUrl(id));
  await expectReady(page);
}

test.describe('4.6 C-01: tradução da frase atual', () => {
  test('abre escondida; o botão e a tecla T mostram e escondem, e a faixa acompanha a frase', async ({ page }) => {
    await openTranslated(page, 'Praticar tradução');
    await expect(toggleTranslation(page)).toHaveText('Mostrar tradução');
    await expect(strip(page)).toHaveCount(0);

    await toggleTranslation(page).click();
    await expect(strip(page)).toHaveText('Primeira tradução.');
    await expect(toggleTranslation(page)).toHaveAttribute('aria-expanded', 'true');

    await sentenceBtn(page, 3).click();
    await expect(strip(page)).toHaveText('Terceira tradução.');
    // Pular e repetir.
    await page.getByRole('button', { name: 'Frase anterior' }).click();
    await expect(strip(page)).toHaveText(LONG.trim());
    await loopBtn(page).click();
    await expect(strip(page)).toHaveText(LONG.trim());
    await page.getByRole('button', { name: 'Próxima frase' }).click();
    await expect(strip(page)).toHaveText('Terceira tradução.');
    await page.getByRole('button', { name: 'Próxima frase' }).click();
    await expect(strip(page)).toHaveText('Esta frase não tem tradução.');

    await page.keyboard.press('t');
    await expect(strip(page)).toHaveCount(0);
    await page.keyboard.press('t');
    await expect(strip(page)).toHaveText('Esta frase não tem tradução.');
    await toggleTranslation(page).click();
    await expect(strip(page)).toHaveCount(0);

    // Cada abertura da tela começa escondida.
    await toggleTranslation(page).click();
    await page.reload();
    await expectReady(page);
    await expect(strip(page)).toHaveCount(0);
  });
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`4.6 C-02: a ${size.width}px, trocar de frase não move o texto nem os controles`, async ({ page }) => {
    await page.setViewportSize(size);
    await openTranslated(page, `Praticar faixa ${size.width}`);
    const playBefore = await playBtn(page).boundingBox();
    const textBefore = await sentenceBtn(page, 1).boundingBox();
    await toggleTranslation(page).click();
    await expect(strip(page)).toBeVisible();
    // Abrir a faixa não empurra o texto nem os controles.
    expect(await playBtn(page).boundingBox()).toEqual(playBefore);
    expect(await sentenceBtn(page, 1).boundingBox()).toEqual(textBefore);

    const places = async () => ({
      strip: (await strip(page).boundingBox())?.height,
      text: await sentenceBtn(page, 1).boundingBox(),
      play: await playBtn(page).boundingBox(),
      toggle: await toggleTranslation(page).boundingBox(),
      next: await page.getByRole('button', { name: 'Próxima frase' }).boundingBox(),
    });
    const first = await places();
    const next = page.getByRole('button', { name: 'Próxima frase' });
    await next.click();
    await expect(strip(page)).toHaveText(LONG.trim());
    // A tradução longa não cabe em duas linhas: a faixa rola por dentro em vez de crescer.
    const overflow = await strip(page).evaluate((element) => element.scrollHeight > element.clientHeight);
    expect(overflow).toBe(true);
    expect(await places()).toEqual(first);
    await next.click();
    await next.click();
    await expect(strip(page)).toHaveText('Esta frase não tem tradução.');
    expect(await places()).toEqual(first);

    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(size.width);
    expect((await toggleTranslation(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });
}
