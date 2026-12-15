import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, expectReady, modes, playBtn } from './support/practice';
import { createText } from './support/texts';
import { CLIPS, heard, MINI, pathOf, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// O texto A toca pelo cadastro (áudio longo); depois, só navegação dentro do app (o motor e o elemento são os mesmos) até o
// Dominar do texto B, pelo seletor de modos do Desvendar.
async function arriveAtDominate(page: Page, prefix: string) {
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
  await modes(page).getByRole('link', { name: 'Dominar' }).click();
  await expectReady(page);
  await expect.poll(async () => (await audioState(page)).paused).toBe(true);
}

test.describe('C-14: o áudio de antes ao entrar e sair do Dominar', () => {
  test('entrar pausa o que tocava; sair sem tocar devolve o mini-player ao áudio de antes, no mesmo ponto', async ({
    page,
  }) => {
    await arriveAtDominate(page, 'Sem tocar');
    await expect(MINI(page)).toHaveCount(0);
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page.getByRole('heading', { name: 'Sem tocar destino', level: 1 })).toBeVisible();
    await expect(MINI(page)).toContainText('Sem tocar antes');
    await expect(MINI(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
    await expect.poll(async () => (await audioState(page)).at).toBeGreaterThan(0.5);
    expect((await audioState(page)).paused).toBe(true);
  });

  test('sair tocando para o som; o ponto guardado segue o de antes (limite aceito, como no Praticar)', async ({
    page,
  }) => {
    await arriveAtDominate(page, 'Tocando');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(page.getByRole('heading', { name: 'Tocando destino', level: 1 })).toBeVisible();
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
    await expect(MINI(page)).not.toContainText('Tocando antes');
    await page.reload();
    await expect(MINI(page)).toContainText('Tocando antes');
  });

  test('o seletor troca entre os três modos na mesma variante', async ({ page }) => {
    await arriveAtDominate(page, 'Seletor');
    await expect(modes(page).getByRole('link', { name: 'Dominar' })).toHaveAttribute('aria-current', 'page');
    await modes(page).getByRole('link', { name: 'Praticar' }).click();
    await expect.poll(() => pathOf(page)).toMatch(/\/praticar$/);
    await expect(modes(page).getByRole('link', { name: 'Praticar' })).toHaveAttribute('aria-current', 'page');
    await modes(page).getByRole('link', { name: 'Desvendar' }).click();
    await expect.poll(() => pathOf(page)).toMatch(/\/desvendar$/);
    await modes(page).getByRole('link', { name: 'Dominar' }).click();
    await expect.poll(() => pathOf(page)).toMatch(/\/dominar$/);
    await expectReady(page);
    // Trocar de modo substitui a entrada: Voltar sai para o Detalhe.
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Seletor destino', level: 1 })).toBeVisible();
  });
});
