import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, expectReady, modes, playBtn } from './support/practice';
import { createText } from './support/texts';
import { CLIPS, heard, MINI, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// O texto A toca pelo cadastro (áudio longo); depois, só navegação dentro do app (o motor e o elemento são os mesmos) até o
// Praticar do texto B, pelo seletor de modos do Desvendar (o Detalhe só ganha o link na T08).
async function arriveAtPractice(page: Page, prefix: string) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  await unravelText(page, `${prefix} destino`, CLIPS);
  const idA = await createText(page, `${prefix} antes`);
  await page.goto(`/textos/${idA}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles(longMp3('longo.mp3', 8));
  const card = page.getByRole('group', { name: 'Áudio da variante' });
  await expect(card.getByRole('slider')).toBeVisible({ timeout: 30_000 });
  await card.getByRole('button', { name: 'Tocar' }).click();
  await expect.poll(async () => (await heard(page)).at).toBeGreaterThan(0.5);
  await expect(MINI(page)).toContainText(`${prefix} antes`);
  await page
    .getByRole('navigation', { name: 'Menu lateral' })
    .getByRole('link', { name: 'Textos', exact: true })
    .click();
  await page.getByRole('link', { name: `${prefix} destino` }).click();
  await page.getByRole('button', { name: 'Começar a desvendar' }).click();
  await modes(page).getByRole('link', { name: 'Praticar' }).click();
  await expectReady(page);
  await expect.poll(async () => (await audioState(page)).paused).toBe(true);
}

test.describe('C-10: o áudio de antes ao entrar e sair do Praticar', () => {
  test('entrar e sair sem tocar devolve o mini-player ao áudio de antes, no mesmo ponto', async ({ page }) => {
    await arriveAtPractice(page, 'Sem tocar');
    await expect(MINI(page)).toHaveCount(0);
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page.getByRole('heading', { name: 'Sem tocar destino', level: 1 })).toBeVisible();
    await expect(MINI(page)).toContainText('Sem tocar antes');
    await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    // O ponto de antes (passou de 0,5 s), não o começo do áudio do Praticar.
    await expect.poll(async () => (await audioState(page)).at).toBeGreaterThan(0.5);
    expect((await audioState(page)).paused).toBe(true);
  });

  test('se o Praticar tocou, o ponto guardado segue o de antes e o áudio de antes sai do mini-player (limite aceito)', async ({
    page,
  }) => {
    await arriveAtPractice(page, 'Tocando');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Tocar');
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page.getByRole('heading', { name: 'Tocando destino', level: 1 })).toBeVisible();
    await expect(MINI(page)).not.toContainText('Tocando antes');
    // O ponto guardado no aparelho é o do áudio de antes: ao recarregar o app ele volta ao mini-player.
    await page.reload();
    await expect(MINI(page)).toContainText('Tocando antes');
  });
});
