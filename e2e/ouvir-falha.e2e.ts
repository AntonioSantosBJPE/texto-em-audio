import type { Page } from '@playwright/test';
import { longMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MINI, makePlayables, panel } from './support/playlist';
import { clearAudio } from './support/unravel';

test.setTimeout(90_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|MEDIA_ELEMENT_ERROR|Failed to fetch/;
const URL_FILA = '/ouvir?fases=concluido&embaralhar=nao';

async function open(page: Page, titles: string[], audio = longMp3('falha.mp3', 4)) {
  await login(page);
  await makePlayables(
    page,
    titles.map((title) => ({ title, phase: 'done' })),
    audio,
  );
  await page.goto(URL_FILA);
  await expect(panel(page).getByText('Pronto para tocar')).toBeVisible();
}

test.describe('C-08: áudio sumido', () => {
  test('o áudio apagado é pulado, a fila segue e a tela avisa', async ({ page }) => {
    await open(page, ['Falha A', 'Falha B', 'Falha C']);
    await clearAudio('Falha B');
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    // O motor só descobre que o áudio sumiu ao chegar nele: "Próximo" pula Falha B.
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(page.getByText('1 áudio não existe mais e foi pulado')).toBeVisible();
    await expect(panel(page).getByText('Tocando · 2 de 2')).toBeVisible();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Falha C' })).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  });

  test('a fila guardada com todos os áudios sumidos é descartada ao recarregar', async ({ page }) => {
    await open(page, ['Sumiu A', 'Sumiu B']);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Pausar' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('tea.player.v1'))).not.toBeNull();
    await clearAudio('Sumiu A');
    await clearAudio('Sumiu B');
    await page.reload();
    // Nada que tocar: o motor descarta a fila guardada, sem erro e sem player fantasma.
    await expect(panel(page).getByText('Pronto para tocar')).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
  });
});

test.describe('C-08: rede fora', () => {
  // O armazenamento de arquivos é outra origem: bloqueá-la é a rede caindo só para o áudio, com o app de pé.
  const dropAudioNetwork = (page: Page) =>
    page.route(
      (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
      (route) => route.abort('connectionfailed'),
    );

  test('para na faixa com "Tentar de novo" e volta do mesmo ponto', async ({ page, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await open(page, ['Rede A', 'Rede B']);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.currentTime ?? 0),
      )
      .toBeGreaterThan(2);
    await panel(page).getByRole('button', { name: 'Pausar' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('tea.player.v1'))).not.toBeNull();
    const point = (await page.evaluate(() => JSON.parse(localStorage.getItem('tea.player.v1') ?? '{}'))).positionMs;
    expect(point).toBeGreaterThan(1500);

    await dropAudioNetwork(page);
    await page.reload();
    await expect(panel(page).getByRole('alert')).toHaveText('Falha ao tocar');
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();

    await page.unrouteAll();
    await panel(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0]?.currentTime ?? 0),
      )
      .toBeGreaterThanOrEqual(point / 1000 - 0.5);
  });

  // Rede toda fora (`navigator.onLine` falso), não só a origem do áudio: o pedido do endereço do áudio também cai.
  test('sem rede de verdade ao tocar: avisa com "Tentar de novo" e toca quando a rede volta', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await open(page, ['Offline A', 'Offline B']);

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByRole('alert')).toHaveText('Falha ao tocar');
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Tentar de novo' })).toBeVisible();

    await context.setOffline(false);
    await panel(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
  });
});
