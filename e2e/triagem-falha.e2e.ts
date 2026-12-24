import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { goOfflineOnTextRead } from './support/offline';
import { createText } from './support/texts';

test.setTimeout(60_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;

test('falha ao abrir a triagem: avisa e o "Tentar de novo" traz a tela quando a rede volta', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  const id = await createText(page, 'Falha na triagem', { body: 'They visit us.' });
  // Abre a triagem uma vez e volta pelo cliente: o código da tela já está no navegador quando a rede cai.
  await page.goto(`/textos/${id}/vocabulario`);
  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  const link = page.getByRole('link', { name: /revisar triagem/ });
  await expect(link).toBeVisible();
  await goOfflineOnTextRead(page, context, id);
  await link.click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar o vocabulário');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('they');
});

test('rede fora no meio: as escolhas ficam na tela e chegam ao servidor quando ela volta', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(ALLOW);
  await login(page);
  const id = await createText(page, 'Triagem sem rede', { body: 'They visit us.' });
  await page.goto(`/textos/${id}/vocabulario`);
  const term = page.getByRole('heading', { level: 2 }).first();
  await expect(term).toHaveText('they');
  await context.setOffline(true);
  await page.keyboard.press('k');
  await expect(term).toHaveText('visit');
  await page.keyboard.press('a');
  await expect(term).toHaveText('us');
  await expect(page.getByText('1 conhecida · 1 para aprender · 0 ignoradas')).toBeVisible();

  const delivered = page.waitForResponse((response) => response.request().method() === 'POST' && response.ok());
  await context.setOffline(false);
  await delivered;
  await expect
    .poll(async () => {
      await page.reload();
      return page.getByText('1 sem decisão').count();
    })
    .toBe(1);
});
