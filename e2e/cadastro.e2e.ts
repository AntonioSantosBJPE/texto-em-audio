import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countTexts, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function openNew(page: Page) {
  await login(page);
  await page.goto('/textos/novo');
  await expect(page.getByRole('heading', { name: 'Novo texto', level: 1 })).toBeVisible();
}

test('o primeiro Salvar troca a URL para a de edição sem remontar a tela: foco, rolagem e digitação seguem', async ({
  page,
}) => {
  await openNew(page);
  await page.getByRole('textbox', { name: 'Título' }).fill('Meu primeiro texto');
  const notes = page.getByRole('textbox', { name: 'Notas do texto' });
  await notes.fill('uma nota');
  // Marca o nó: se a tela remontasse, a marca sumiria.
  await page.evaluate(() => {
    (document.getElementById('text-notes') as HTMLElement & { __mark?: boolean }).__mark = true;
  });

  // Segura a resposta para digitar durante o envio.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await held;
    return route.continue();
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toHaveText('Salvando…');
  await notes.click();
  await page.keyboard.type(' e mais');
  release();

  await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}\/editar$/);
  await expect(page.getByRole('heading', { name: 'Editar texto', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (document.getElementById('text-notes') as { __mark?: boolean }).__mark)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('text-notes');
  await expect(notes).toHaveValue('uma nota e mais');
  await expect(page.getByRole('status')).toHaveText('Mudanças não salvas');
  expect(await countTexts()).toBe(1);

  // Recarregar na URL de edição mostra o que foi salvo.
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Meu primeiro texto');
  await expect(page.getByRole('textbox', { name: 'Notas do texto' })).toHaveValue('uma nota');
});
