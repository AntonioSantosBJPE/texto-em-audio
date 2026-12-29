import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { detailUrl, expectDetail, makeText } from './support/study';
import {
  announcer,
  expectSentence,
  heard,
  listen,
  MINI,
  next,
  pathOf,
  previous,
  readPosition,
  resumeNotice,
  reveal,
  search,
  TRACK_SOUND,
  translation,
  unravelText,
  unravelUrl,
} from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const plays = async (page: Page) => (await heard(page)).plays.length;

// Texto de quatro frases com áudio; o som é rastreado para provar o que o espaço faz.
async function open(page: Page, title: string, frase?: number) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title);
  await page.goto(unravelUrl(id, frase));
  return id;
}

test.describe('C-16: teclado com o foco de verdade', () => {
  test('espaço ouve com o foco em vários botões, e depois de clicar em "Próxima"', async ({ page }) => {
    await open(page, 'Espaço ouve');
    await next(page).click();
    await expectSentence(page, 2);
    await expect(next(page)).toBeFocused();
    // O espaço não aciona o botão focado: ouve, e a frase continua a mesma.
    await page.keyboard.press('Space');
    await expect.poll(() => plays(page)).toBe(1);
    await expectSentence(page, 2);

    for (const button of [reveal(page), previous(page), page.getByRole('button', { name: /Frase 4\./ })]) {
      // biome-ignore lint/performance/noAwaitInLoops: um botão de cada vez, com o som contado antes e depois
      const before = await plays(page);
      await button.focus();
      await expect(button).toBeFocused();
      await page.keyboard.press('Space');
      await expect.poll(() => plays(page)).toBeGreaterThan(before);
      await expectSentence(page, 2);
      await expect(translation(page)).toHaveAttribute('data-translation', 'hidden');
    }
  });

  test('Enter aciona o botão focado; setas e T agem; Ctrl, Alt e Meta não', async ({ page }) => {
    await open(page, 'Enter e setas');
    await reveal(page).focus();
    await page.keyboard.press('Enter');
    await expect(translation(page)).toHaveAttribute('data-translation', 'shown');
    await page.keyboard.press('Enter');
    await expect(translation(page)).toHaveAttribute('data-translation', 'hidden');
    await next(page).focus();
    await page.keyboard.press('Enter');
    await expectSentence(page, 2);

    await page.keyboard.press('t');
    await expect(translation(page)).toHaveAttribute('data-translation', 'shown');
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, 3);
    // A tradução volta a se esconder na frase nova.
    await expect(translation(page)).toHaveAttribute('data-translation', 'hidden');
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, 2);

    // Com Ctrl, Alt ou Meta o atalho do app não vale. Com o foco num botão, o navegador ainda pode ativá-lo (Ctrl+Espaço
    // solto sobre "Próxima" clica nele): é a ativação nativa do botão, não o atalho, e o app não a impede. Por isso as
    // combinações valem aqui com o foco num ponto neutro, o corpo da página.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator('body')).toBeFocused();
    for (const combo of ['Control+ArrowRight', 'Alt+ArrowRight', 'Meta+ArrowRight', 'Control+t', 'Control+Space']) {
      // biome-ignore lint/performance/noAwaitInLoops: uma combinação de cada vez
      await page.keyboard.press(combo);
    }
    await expectSentence(page, 2);
    await expect(translation(page)).toHaveAttribute('data-translation', 'hidden');
    expect(await plays(page)).toBe(0);
  });

  test('com a lista aberta no celular, as teclas não valem', async ({ page }) => {
    await open(page, 'Lista aberta');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /^Frase 1 de 4, abrir a lista$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Frases' })).toBeVisible();
    // O foco inicial fica em "Fechar", e o espaço o acionaria (é o botão, não o atalho): o foco vai para o próprio diálogo, onde
    // nenhuma tecla ativa algo, e cada tecla confere que o diálogo segue aberto e que nada agiu por trás.
    const dialog = page.getByRole('dialog', { name: 'Frases' });
    await dialog.focus();
    await expect(dialog).toBeFocused();
    for (const key of ['ArrowRight', 'ArrowLeft', 'Space', 't']) {
      // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez, conferindo depois de cada uma
      await page.keyboard.press(key);
      await expect(dialog).toBeVisible();
      await expect(dialog).toBeFocused();
    }
    expect(await plays(page)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectSentence(page, 1);
    await expect(translation(page)).toHaveAttribute('data-translation', 'hidden');
    expect(await plays(page)).toBe(0);
  });
});

test.describe('C-24: o foco não se perde', () => {
  test('trocar de frase, na primeira e na última, terminar e "Ver de novo"', async ({ page }) => {
    await open(page, 'Foco da tela');
    // Primeira frase: "Anterior" está desligado, mas existe e guarda o foco.
    await expect(previous(page)).toHaveAttribute('aria-disabled', 'true');
    await next(page).click();
    await previous(page).click();
    await expectSentence(page, 1);
    await expect(previous(page)).toBeFocused();

    for (const n of [2, 3, 4]) {
      // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem
      await next(page).click();
      await expectSentence(page, n);
      await expect(next(page)).toBeFocused();
    }
    // Última frase: o mesmo botão passa a "Concluir", ainda com o foco; concluir leva o foco ao aviso de fim.
    await expect(next(page)).toHaveText('Concluir');
    await next(page).click();
    const end = page.getByRole('heading', { name: 'Você chegou ao fim das 4 frases' });
    await expect(end).toBeFocused();

    await page.getByRole('button', { name: 'Ver de novo' }).click();
    await expectSentence(page, 1);
    await expect(listen(page)).toBeFocused();

    // Pelo teclado: as setas levam à última e ao fim; o foco não cai no corpo da página.
    for (let n = 0; n < 4; n++) {
      // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez
      await page.keyboard.press('ArrowRight');
    }
    await expect(end).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, 4);
    await expect(listen(page)).toBeFocused();
  });

  test('a frase nova é anunciada, e cada texto leva o seu idioma', async ({ page }) => {
    await open(page, 'Anúncio e idioma');
    await expect(announcer(page)).toHaveText('Frase 1 de 4: Frase 1.');
    await next(page).click();
    await expect(announcer(page)).toHaveText('Frase 2 de 4: Frase 2.');
    await expect(announcer(page).locator('[lang]')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Anúncio e idioma', level: 1 })).toHaveAttribute('lang', 'en');
    await expect(page.locator('p[lang="en"]').filter({ hasText: /^Frase 2\.$/ })).toHaveCount(1);
    await expect(translation(page)).toHaveAttribute('lang', 'pt-BR');
    await expect(page.getByRole('complementary', { name: 'Frases' }).locator('[lang="en"]').first()).toBeVisible();
  });

  test('abrir e fechar a lista no celular, e escolher uma frase', async ({ page }) => {
    await open(page, 'Foco da lista');
    await page.setViewportSize({ width: 390, height: 844 });
    const counter = page.getByRole('button', { name: /abrir a lista$/ });
    await counter.click();
    const dialog = page.getByRole('dialog', { name: 'Frases' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Fechar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(counter).toBeFocused();

    await counter.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(counter).toBeFocused();

    await counter.click();
    await dialog.getByRole('button', { name: /Frase 3\./ }).click();
    await expect(dialog).toHaveCount(0);
    await expectSentence(page, 3);
    expect(search(page)).toEqual({ frase: '3' });
    // O foco não vai para o corpo da página: fica em algo da tela, onde o teclado continua.
    await expect(page.locator('body')).not.toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, 4);
  });
});

test.describe('4.2, C-12: aviso e fim pelo teclado', () => {
  test('"Começar do início" leva o foco a "Ouvir"; no fim, rádios, botão e ← pelo teclado', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Fim no teclado', { sentences: 3, audio: true });
    await setPhase('Fim no teclado', 'unraveling');
    await page.goto(unravelUrl(id, 2));
    await expectSentence(page, 2);
    await expect.poll(() => readPosition('Fim no teclado')).toBe(2);
    await page.goto(unravelUrl(id));
    await expect(resumeNotice(page)).toContainText('Continuando da frase 2');
    await page.getByRole('button', { name: 'Começar do início' }).focus();
    await page.keyboard.press('Enter');
    await expectSentence(page, 1);
    await expect(listen(page)).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expectSentence(page, 3);
    await page.keyboard.press('ArrowRight');
    const heading = page.getByRole('heading', { name: 'Você chegou ao fim das 3 frases' });
    await expect(heading).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expectSentence(page, 3);
    await page.keyboard.press('ArrowRight');
    await expect(heading).toBeFocused();

    // Tab entra no grupo, as setas trocam a escolha (sem sair do fim) e o Tab seguinte chega ao botão.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('radio', { name: /^60%/ })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('radio', { name: /^80%/ })).toBeChecked();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: /^60%/ })).toBeChecked();
    await expect(heading).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Mudar para Praticar' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => pathOf(page)).toBe(`/textos/${id}/praticar`);
  });
});

test.describe('C-19: menu, barra inferior e mini-player somem e voltam', () => {
  for (const [name, width, height] of [
    ['no computador (1280)', 1280, 800],
    ['no celular (390)', 390, 844],
  ] as const) {
    test(name, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(TRACK_SOUND);
      await login(page);
      const id = await unravelText(page, `Modo foco ${width}`);
      const chrome = width === 1280 ? 'Menu lateral' : 'Barra inferior';
      const bar = page.getByRole('navigation', { name: chrome });

      await page.goto(detailUrl(id));
      await expect(bar).toBeVisible();
      // O mini-player só aparece com algo carregado: toca uma frase do Detalhe.
      await page.getByRole('button', { name: /Frase 1\./ }).click();
      await expect(MINI(page)).toBeVisible();

      await page.getByRole('button', { name: 'Começar a desvendar' }).click();
      await expectSentence(page, 1);
      // Só o seletor de modos (1.7, D8) é navegação aqui; o menu da casca some.
      await expect(page.getByRole('navigation')).toHaveCount(1);
      await expect(page.getByRole('navigation', { name: 'Modo' })).toBeVisible();
      await expect(MINI(page)).toHaveCount(0);
      await expect(bar).toHaveCount(0);

      await page.getByRole('link', { name: 'Voltar ao texto' }).click();
      await expectDetail(page, `Modo foco ${width}`);
      await expect(bar).toBeVisible();
      await expect(MINI(page)).toBeVisible();
    });
  }
});
