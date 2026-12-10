import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createText } from './support/texts';

// C-15: o Chromium do Playwright pode não trazer o decodificador de M4A (AAC); o Chrome instalado traz.
test.use({ channel: 'chrome' });

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

test('M4A é lido e enviado no Chrome, com a CSP do build', async ({ page }) => {
  await login(page);
  const id = await createText(page, 'CSP M4A');
  await page.goto(`/textos/${id}/editar?passo=3`);
  await page.getByLabel('Arquivo de áudio').setInputFiles({
    name: 'envio-1.m4a',
    mimeType: 'audio/mp4',
    buffer: readFileSync(join(import.meta.dirname, '..', 'seed', 'audio', 'exemplo-1.m4a')),
  });
  const card = page.getByRole('group', { name: 'Áudio da variante' });
  await expect(card).toContainText('envio-1.m4a');
  await expect(card).toContainText(/0:0[78]/);
});
