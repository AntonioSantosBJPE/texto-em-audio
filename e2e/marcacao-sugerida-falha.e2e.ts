import type { Page } from '@playwright/test';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioSeconds, waitAudio } from './support/marking';
import { isAudioFile, prepareSuggestion, suggestButton } from './support/suggestion';

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\/|MEDIA_ELEMENT_ERROR/;

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const notDownloaded = (page: Page) => page.getByRole('alert').filter({ hasText: 'Não foi possível baixar o áudio.' });
// Com a rede toda fora o cartão do áudio e o mini-player também podem falhar, cada um com o seu "Tentar de novo".
const retry = (page: Page) => notDownloaded(page).getByRole('button', { name: 'Tentar de novo' });
const ready = (page: Page) => page.getByRole('status').filter({ hasText: 'Sugestão pronta: 4 frases' });
const card = (page: Page) => page.getByRole('group', { name: 'Áudio da variante' });

// Toca o áudio do passo 3 por meio segundo: o navegador guarda a resposta do `<audio>` no cache.
async function playCard(page: Page) {
  await card(page).getByRole('button', { name: 'Tocar' }).click();
  await waitAudio(page, 0.5);
  await card(page).getByRole('button', { name: 'Pausar' }).click();
  expect(await audioSeconds(page)).toBeGreaterThan(0);
}

test('C-07: com a rede toda fora avisa, nada muda, e "Tentar de novo" preenche quando ela volta', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await prepareSuggestion(page, 'Sem rede');
  await playCard(page);
  await page.reload();
  await expect(suggestButton(page)).toBeVisible();

  await context.setOffline(true);
  await suggestButton(page).click();
  await expect(notDownloaded(page)).toContainText('Nada mudou. Confira a conexão.');
  await expect(page.getByRole('status').filter({ hasText: /^Salvo$/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Desfazer sugestão' })).toHaveCount(0);

  await context.setOffline(false);
  await retry(page).click();
  await expect(ready(page)).toHaveCount(1);
  await expect(notDownloaded(page)).toHaveCount(0);
});

test('C-07: download recusado avisa e deixa tentar de novo', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await prepareSuggestion(page, 'Recusado');
  await page.route(isAudioFile(page), (route) =>
    route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, body: 'Forbidden' }),
  );
  await suggestButton(page).click();
  await expect(notDownloaded(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desfazer sugestão' })).toHaveCount(0);
  await page.unrouteAll({ behavior: 'wait' });
  await retry(page).click();
  await expect(ready(page)).toHaveCount(1);
});

test('C-07: áudio ilegível avisa e abre a marcação', async ({ page, consoleGuard }) => {
  consoleGuard.allow(ALLOW);
  await prepareSuggestion(page, 'Ilegível');
  await page.route(isAudioFile(page), (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      headers: { 'access-control-allow-origin': '*' },
      body: 'isto não é um áudio',
    }),
  );
  await suggestButton(page).click();
  const alert = page.getByRole('alert').filter({ hasText: 'Não foi possível ler este áudio.' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Marcar tocando' }).click();
  await expect(page).toHaveURL(/modo=marcar/);
});

test('C-07: sugere depois de o mesmo áudio ter tocado na tela', async ({ page }) => {
  await prepareSuggestion(page, 'Tocado');
  await playCard(page);
  await suggestButton(page).click();
  await expect(ready(page)).toHaveCount(1);
});
