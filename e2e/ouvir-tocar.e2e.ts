import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { CAPTURE_MEDIA_SESSION, MINI, makePlayables, mediaAction, mediaTitle, panel } from './support/playlist';

test.setTimeout(90_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const TITLES = ['Tocar A', 'Tocar B', 'Tocar C'];

// Áudios longos (cerca de 33 s): quem muda de faixa é o teste, não o fim do áudio.
async function start(page: Parameters<typeof makePlayables>[0]) {
  await page.addInitScript(CAPTURE_MEDIA_SESSION);
  await login(page);
  await makePlayables(
    page,
    TITLES.map((title) => ({ title, phase: 'done' })),
    longMp3('tocar.mp3', 4),
  );
  await page.goto('/ouvir?embaralhar=nao');
  await page.getByRole('button', { name: 'Tocar fila' }).click();
  await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
}

test.describe('C-05: a fila toca e responde a próxima e anterior', () => {
  test('tela: tocar, pausar, próximo e anterior; o título e a Media Session acompanham', async ({ page }) => {
    await start(page);
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Tocar A' })).toBeVisible();
    // O painel já mostra a faixa: o mini-player do menu lateral não a repete.
    await expect(MINI(page)).toHaveCount(0);
    await expect.poll(() => mediaTitle(page)).toContain('Tocar A');
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Tocar B' })).toBeVisible();
    await expect.poll(() => mediaTitle(page)).toContain('Tocar B');
    await panel(page).getByRole('button', { name: 'Texto anterior' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Pausar' }).click();
    await expect(panel(page).getByRole('button', { name: 'Tocar' })).toBeVisible();
  });

  test('a fila segue ao navegar: o mini-player mostra "Fila · n/total" e o "Próximo" dele anda', async ({ page }) => {
    await start(page);
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Textos' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Textos' })).toBeVisible();
    await expect(MINI(page)).toContainText('Fila · 1/3');
    await expect(MINI(page)).toContainText('Tocar A');
    await expect(MINI(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await MINI(page).getByRole('button', { name: 'Próximo' }).click();
    await expect(MINI(page)).toContainText('Fila · 2/3');
    await expect(MINI(page)).toContainText('Tocar B');
    // De volta a Ouvir, a tela reconhece a fila e o painel mostra a mesma faixa.
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ouvir' }).click();
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await expect(MINI(page)).toHaveCount(0);
  });

  test('Media Session: próxima e anterior movem a fila; com repetir, a última volta à primeira', async ({ page }) => {
    await start(page);
    await mediaAction(page, 'nexttrack');
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await mediaAction(page, 'nexttrack');
    await expect(panel(page).getByText('Tocando · 3 de 3')).toBeVisible();
    await mediaAction(page, 'previoustrack');
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await mediaAction(page, 'nexttrack');
    await expect(panel(page).getByText('Tocando · 3 de 3')).toBeVisible();
    // Sem repetir não há próxima depois da última.
    await expect(panel(page).getByRole('button', { name: 'Próximo texto' })).toHaveAttribute('aria-disabled', 'true');
    await panel(page).getByRole('button', { name: 'Repetir a fila' }).click();
    await expect(panel(page).getByRole('button', { name: 'Próximo texto' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await mediaAction(page, 'nexttrack');
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  });

  test('embaralhar durante a reprodução mantém a faixa que toca e a posição na fila', async ({ page }) => {
    await start(page);
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Embaralhar' }).click();
    await expect(panel(page).getByRole('button', { name: 'Embaralhar', pressed: true })).toBeVisible();
    await expect(panel(page).getByText('Tocando · 2 de 3')).toBeVisible();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Tocar B' })).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  });
});
