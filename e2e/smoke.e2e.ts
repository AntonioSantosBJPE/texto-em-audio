import { expect, test } from './support/fixtures';

test('a tela de login abre pelo build de produção', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Texto em Áudio' })).toBeVisible();
});
