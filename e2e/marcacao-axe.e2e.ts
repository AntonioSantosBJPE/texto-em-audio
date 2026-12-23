import type { Page } from '@playwright/test';
import { TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { E2E_ORIGIN } from './support/env';
import { expect, test } from './support/fixtures';
import { addText, enterMarking, mainButton, prepare, waitAudio } from './support/marking';

const ALLOW = /Failed to load resource|net::ERR|MEDIA_ELEMENT_ERROR|Failed to fetch/;
const THREE: [number, number][] = [
  [0, 1200],
  [1200, 3600],
  [3600, 5700],
];

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Alvos de toque de 44 px e sem rolagem horizontal, no que está na tela agora.
async function expectTouchAndScroll(page: Page, label: string) {
  await animationsSettled(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label}: rolagem horizontal`).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], label, [role=button]')]
      .filter((node) => node.checkVisibility() && !node.closest('.sr-only'))
      .map((node) => {
        const box = node.getBoundingClientRect();
        return {
          name: node.getAttribute('aria-label') ?? node.textContent?.trim().slice(0, 30) ?? '',
          h: Math.round(box.height),
          w: Math.round(box.width),
        };
      })
      .filter((item) => item.h > 0 && (item.h < 44 || item.w < 44)),
  );
  expect(small, `${label}: alvos abaixo de 44 px`).toEqual([]);
}

const SIZES = [
  { name: '1280', width: 1280, height: 800 },
  { name: '390', width: 390, height: 844 },
] as const;
const THEMES = ['light', 'dark'] as const;

// O tema é a classe `dark` no <html> (é o que o app aplica a partir do cookie): trocá-la mantém o estado da tela, que um
// recarregamento perderia (marcas não salvas, áudio tocando).
const setTheme = (page: Page, theme: (typeof THEMES)[number]) =>
  page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');

// Um percurso só: em cada estado da tela, o axe (e, no celular, os alvos de toque) roda nos dois temas e nas duas larguras.
// Voltam ao 1280 claro no fim, onde o percurso segue.
test('C-22: axe no passo 3 e na marcação, nos dois temas e nas duas larguras', async ({
  page,
  context,
  baseURL,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  test.setTimeout(120_000);
  const first = SIZES[0];
  await page.setViewportSize({ width: first.width, height: first.height });
  await context.addCookies([{ name: 'theme', value: 'light', url: baseURL ?? '' }]);
  // Sair de uma tela com marcas não salvas pergunta; aqui só interessa a tela.
  page.on('dialog', (dialog) => void dialog.accept());
  const check = async (label: string) => {
    for (const theme of THEMES) {
      for (const size of SIZES) {
        const where = `${label} (${theme}, ${size.name})`;
        // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, medido combinação por combinação
        await page.setViewportSize({ width: size.width, height: size.height });
        await setTheme(page, theme);
        expect(await axeViolations(page), where).toEqual([]);
        if (size.width === 390) await expectTouchAndScroll(page, where);
      }
    }
    await page.setViewportSize({ width: first.width, height: first.height });
    await setTheme(page, 'light');
  };

  // Passo 3 sem marcas e marcação pausada.
  await prepare(page, 'Axe');
  await check('passo 3 sem marcas');
  await enterMarking(page);
  await check('marcação pausada');

  // Tocando.
  await mainButton(page).click();
  await waitAudio(page, 0.4);
  await expect(page.getByRole('button', { name: 'Pausar' })).not.toHaveAttribute('aria-disabled', 'true');
  await check('marcação tocando');

  // Completo: a última frase marcada, e o passo 3 todo marcado.
  await addText(page, 'Axe completo', [...THREE, null]);
  await check('passo 3 com buraco');
  await enterMarking(page, 'Continuar da frase 4');
  await page.getByRole('button', { name: '1×' }).click();
  await mainButton(page).click();
  await waitAudio(page, 6.1);
  await mainButton(page).click();
  await expect(mainButton(page)).toHaveText('Salvar marcações');
  await check('marcação completa');
  await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
  await expect(page.locator('#mark-restart')).toBeVisible();
  await check('passo 3 completo');

  // Falta: o áudio acaba com frases sem marca.
  await addText(page, 'Axe falta', [THREE[0] ?? [0, 1200], THREE[1] ?? [1200, 3600], null, null]);
  await enterMarking(page, 'Continuar da frase 3');
  await page.getByRole('button', { name: '1×' }).click();
  await mainButton(page).click();
  await expect(page.getByRole('alert')).toContainText('O áudio acabou e 2 frases ficaram sem marcar.', {
    timeout: 15_000,
  });
  await check('marcação com frases faltando');

  // Falha ao tocar.
  await addText(page, 'Axe falha', THREE);
  await page.route(
    (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
    (route) => route.abort('connectionfailed'),
  );
  await enterMarking(page, 'Continuar da frase 4');
  await expect(page.getByRole('alert')).toContainText('Não foi possível tocar o áudio.');
  await check('marcação com falha');
});

test.describe('C-22: sem rolagem e com o botão à vista, com título e frase longos', () => {
  const TITLE =
    'Uma entrevista muito longa sobre a vida de uma pessoa que mudou de cidade várias vezes ao longo dos anos';
  const LONG = `${'Esta é uma frase muito longa que continua e continua para testar a quebra de linha na tela de marcação '.repeat(3)}fim`;
  const BODY = `${LONG}. Dois. Três. Quatro.`;

  for (const size of [
    { name: '390×844', width: 390, height: 844 },
    { name: '390×640', width: 390, height: 640 },
  ]) {
    test(`celular ${size.name}: o botão principal fica dentro da tela e nada rola de lado`, async ({
      page,
      context,
    }) => {
      test.setTimeout(60_000);
      await context.addCookies([{ name: 'theme', value: 'light', url: E2E_ORIGIN }]);
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.addInitScript(TRACK_AUDIO_ELEMENTS);
      await login(page);
      expect(LONG.length).toBeGreaterThan(280);
      await addText(page, TITLE, undefined, { body: BODY });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
      await enterMarking(page);
      await expect(page.getByText(/Esta é uma frase muito longa/).first()).toBeVisible();
      const box = await mainButton(page).boundingBox();
      expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.y ?? 0) + (box?.height ?? 0), 'o botão termina dentro da tela').toBeLessThanOrEqual(size.height);
      expect(box?.height).toBeGreaterThanOrEqual(80);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
      await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
    });
  }
});
