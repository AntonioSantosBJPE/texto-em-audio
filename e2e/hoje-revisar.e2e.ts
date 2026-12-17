import type { Page } from '@playwright/test';
import { longMp3, TRACK_AUDIO_ELEMENTS } from './support/audio-files';
import { login } from './support/auth';
import { addStudySessionToday, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MINI, makePlayables } from './support/playlist';
import { makeTodayTexts } from './support/today';

test.setTimeout(30_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const TITLES = ['Revisar A', 'Revisar B', 'Revisar C'];
const play = (page: Page) => page.getByRole('button', { name: 'Tocar a revisão' });
const pause = (page: Page) => page.getByRole('button', { name: 'Pausar a revisão' });
const minutes = (page: Page, value: number, goal = 20) =>
  page.locator('main p').filter({ hasText: new RegExp(`^${value}\\s*/ ${goal} min$`) });

async function open(page: Page) {
  await login(page);
  await makePlayables(
    page,
    TITLES.map((title) => ({ title, phase: 'done' })),
    longMp3('revisar.mp3', 8),
  );
  await page.goto('/');
}

test.describe('C-05: revisar ouvindo', () => {
  test('o cartão conta os concluídos tocáveis e o play toca sem sair da Hoje: mini-player, pausar e retomar', async ({
    page,
  }) => {
    await open(page);
    const card = page.locator('section').filter({ has: page.getByText('Revisar ouvindo', { exact: true }) });
    await expect(card).toContainText('3 textos');
    await expect(card).toContainText('embaralhado');
    await expect(MINI(page)).toHaveCount(0);

    await play(page).click();
    await expect(pause(page)).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    await expect(MINI(page)).toContainText('Fila · 1/3');
    await expect(page).toHaveURL(/\/$/);

    await pause(page).click();
    await expect(play(page)).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    await play(page).click();
    await expect(pause(page)).toBeVisible();
  });

  test('o cartão abre Ouvir com o critério dos concluídos na URL', async ({ page }) => {
    await open(page);
    await page.getByRole('link', { name: 'Concluídos', exact: true }).click();
    await expect(page).toHaveURL(/\/ouvir\?.*fases=concluido/);
    await expect(page.getByRole('list', { name: 'Fila' }).getByRole('listitem')).toHaveCount(3);
  });

  test('sem concluído com áudio o cartão some', async ({ page }) => {
    await login(page);
    // Concluído sem áudio não é tocável; o que está em estudo não entra na revisão.
    await makeTodayTexts(page, [
      { title: 'Revisar Mudo', phase: 'done', listens: 1 },
      { title: 'Revisar Em Curso', phase: 'practicing', listens: 1 },
    ]);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await expect(page.getByText('Revisar ouvindo')).toHaveCount(0);
  });
});

test.describe('C-06: os minutos andam com a revisão tocando', () => {
  test('14 min e 55 s semeados: tocar não soma no aparelho, a batida de 30 s entrega e a tela mostra 15 min sem recarregar', async ({
    page,
  }) => {
    await page.addInitScript(TRACK_AUDIO_ELEMENTS);
    await open(page);
    await addStudySessionToday('Revisar A', 14 * 60 + 55, 'practice');
    await page.goto('/');
    await expect(minutes(page, 14)).toBeVisible();

    // O relógio da página nas mãos do teste: o áudio é real, a batida (setInterval) e a data é que andam.
    await page.clock.install();
    await play(page).click();
    await expect(pause(page)).toBeVisible();
    await expect(minutes(page, 14)).toBeVisible();

    // O áudio conta como ativo só até 5 s depois do último avanço dele: basta o áudio andar de verdade (1 s; sem isso a
    // batida não soma) e então o relógio da página corre até a batida. Não é preciso esperar os 5 s em tempo real.
    await page.waitForFunction(() =>
      (window as unknown as { __audios: HTMLAudioElement[] }).__audios.some((audio) => audio.currentTime > 1),
    );
    await page.clock.runFor(31_000);
    await expect(minutes(page, 15)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
});
