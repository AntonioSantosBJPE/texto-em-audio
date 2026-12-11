import type { Page } from '@playwright/test';
import { audioFixture, longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const MINI = (page: Page) => page.getByRole('region', { name: 'Player' });
const card = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });
const wave = (page: Page) => card(page).getByRole('slider', { name: 'Posição do áudio' });
const ALLOW = /Failed to load resource|net::ERR|MEDIA_ELEMENT_ERROR|Failed to fetch/;

async function seconds(page: Page): Promise<number> {
  const text = (await wave(page).getAttribute('aria-valuetext')) ?? '';
  const match = /^(\d+):(\d\d) de /.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
}

// Texto com áudio longo, tocado até passar de `minSeconds` e pausado: o aparelho guarda esse ponto.
async function pausedAt(page: Page, title: string, minSeconds = 2) {
  const id = await createText(page, title);
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(longMp3(`${title}.mp3`));
  await expect(wave(page)).toBeVisible();
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await expect.poll(() => seconds(page)).toBeGreaterThanOrEqual(minSeconds);
  await card(page).getByRole('button', { name: 'Pausar' }).click();
  const point = await seconds(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tea.player.v1'))).not.toBeNull();
  return { id, point };
}

// O armazenamento de arquivos é outra origem: bloqueá-la é a rede caindo só para o áudio, com o app de pé.
const dropAudioNetwork = (page: Page) =>
  page.route(
    (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
    (route) => route.abort('connectionfailed'),
  );

test('C-06: a rede cai, aparece o erro; "Tentar de novo" volta ao mesmo ponto e o foco não vai ao body', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  const { id, point } = await pausedAt(page, 'Rede cai');
  await dropAudioNetwork(page);
  await page.goto(`/textos/${id}/editar?passo=3`);

  // O motor devolve o player ao ponto e tenta carregar: sem rede, falha de forma que a pessoa vê e ouve (alerta).
  await expect(card(page).getByRole('alert')).toHaveText('Não foi possível tocar o áudio.');
  await expect(MINI(page)).toContainText('Falha ao tocar');

  await page.unrouteAll();
  const retry = card(page).getByRole('button', { name: 'Tentar de novo' });
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  expect(await seconds(page), 'voltou ao ponto, não ao começo').toBeGreaterThanOrEqual(point);
  await expect(card(page).getByRole('alert')).toHaveCount(0);
  const focused = await page.evaluate(() => document.activeElement?.tagName ?? '');
  expect(focused, 'o foco não caiu no body').not.toBe('BODY');
  await expect(card(page).locator('[data-player-toggle]')).toBeFocused();
});

test('C-06: no mini-player, o mesmo erro e o mesmo retorno, com o foco no botão de tocar', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  await pausedAt(page, 'Rede cai no mini');
  await dropAudioNetwork(page);
  await page.goto('/textos');
  await expect(MINI(page)).toContainText('Falha ao tocar');
  await page.unrouteAll();
  const retry = MINI(page).getByRole('button', { name: 'Tentar de novo' });
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeFocused();
});

// A rede cai quando o teste manda: a requisição do áudio fica presa até `release()`, que vem depois de o foco estar no
// botão de tocar. Sem relógio, a falha nunca chega antes do foco, por mais lenta que seja a máquina.
function holdAudioNetwork(page: Page) {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const routed = page.route(
    (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
    async (route) => {
      await released;
      await route.abort('connectionfailed').catch(() => undefined);
    },
  );
  return { routed, release };
}

test('C-16: a falha que chega com o foco no botão de tocar leva o foco a "Tentar de novo", no cartão e no mini', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  const { id } = await pausedAt(page, 'Foco na falha', 1);

  const cardNetwork = holdAudioNetwork(page);
  await cardNetwork.routed;
  await page.goto(`/textos/${id}/editar?passo=3`);
  const toggle = card(page).locator('[data-player-toggle]');
  await toggle.focus();
  await expect(toggle).toBeFocused();
  cardNetwork.release();
  await expect(card(page).getByRole('alert')).toHaveText('Não foi possível tocar o áudio.', { timeout: 15_000 });
  await expect(card(page).getByRole('button', { name: 'Tentar de novo' })).toBeFocused();
  await page.unrouteAll();

  const miniNetwork = holdAudioNetwork(page);
  await miniNetwork.routed;
  await page.goto('/textos');
  const miniToggle = MINI(page).locator('[data-mini-toggle]');
  await miniToggle.focus();
  await expect(miniToggle).toBeFocused();
  miniNetwork.release();
  await expect(MINI(page).getByRole('alert')).toHaveText('Falha ao tocar', { timeout: 15_000 });
  await expect(MINI(page).getByRole('button', { name: 'Tentar de novo' })).toBeFocused();
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`C-18: axe sem violações com o player em uso, ${size.width} px, tema ${theme}`, async ({
      page,
      context,
      baseURL,
      consoleGuard,
    }) => {
      consoleGuard.allow(ALLOW);
      await page.setViewportSize(size);
      await context.addCookies([{ name: 'theme', value: theme, url: baseURL ?? '' }]);
      await login(page);
      const id = await createText(page, 'Acessível');
      await page.goto(`/textos/${id}/editar?passo=3`);
      await page.getByLabel('Arquivo de áudio').setInputFiles(audioFixture('exemplo-1.mp3', 'acessivel.mp3'));
      await expect(wave(page)).toBeVisible();

      // Cartão pronto, parado.
      expect(await axeViolations(page)).toEqual([]);

      // Tocando: o cartão e, no computador, o mini-player no pé do menu.
      await card(page).getByRole('button', { name: 'Tocar' }).click();
      await expect(card(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);

      // Fora do cartão: o mini-player em uso (celular: acima da barra).
      await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
      await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
      await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);

      // Falha: o estado de erro, com o botão de tentar de novo.
      await dropAudioNetwork(page);
      await page.goto('/textos');
      await expect(MINI(page)).toContainText('Falha ao tocar');
      expect(await axeViolations(page)).toEqual([]);
      if (size.width === 390) {
        for (const button of await MINI(page).getByRole('button').all()) {
          // biome-ignore lint/performance/noAwaitInLoops: poucas medidas, em sequência
          const box = await button.boundingBox();
          expect(box?.width ?? 0, 'alvo de toque').toBeGreaterThanOrEqual(44);
          expect(box?.height ?? 0, 'alvo de toque').toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
}
