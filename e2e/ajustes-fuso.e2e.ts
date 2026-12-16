import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(resetSettings);
test.afterEach(resetSettings);

const trigger = (page: Page) => page.getByRole('combobox', { name: 'Fuso horário' });
const saved = (page: Page) => page.getByRole('status').filter({ hasText: 'Salvo' });

async function open(page: Page) {
  await login(page);
  await page.goto('/ajustes');
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
}

test.describe('C-06: fuso horário', () => {
  test('começa em Recife, lista os quatro fusos do leste para o oeste e a escolha fica salva depois de recarregar', async ({
    page,
  }) => {
    await open(page);
    await expect(trigger(page)).toContainText('Recife (UTC−3)');
    await expect(page.getByText('Em que dia conta o seu estudo.')).toBeVisible();

    await trigger(page).click();
    const options = page.getByRole('option');
    await expect(options).toHaveText(['Fernando de NoronhaUTC−2', 'RecifeUTC−3', 'ManausUTC−4', 'Rio BrancoUTC−5']);
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);

    await options.nth(2).click();
    await expect(trigger(page)).toContainText('Manaus (UTC−4)');
    await expect(saved(page)).toBeVisible();
    await page.reload();
    await expect(trigger(page)).toContainText('Manaus (UTC−4)');
  });

  test('pelo teclado: abrir, descer e confirmar escolhe o fuso e devolve o foco ao seletor', async ({ page }) => {
    await open(page);
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(trigger(page)).toContainText('Rio Branco (UTC−5)');
    await expect(trigger(page)).toBeFocused();
    await expect(saved(page)).toBeVisible();
  });

  test.describe('aparelho em outro fuso do Brasil', () => {
    test.use({ timezoneId: 'America/Manaus' });

    test('"Usar o do aparelho" fica no topo e escolhê-lo salva esse fuso', async ({ page }) => {
      await open(page);
      await trigger(page).click();
      const options = page.getByRole('option');
      await expect(options).toHaveCount(5);
      await expect(options.first()).toContainText('Usar o do aparelho: Manaus');
      expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
      await options.first().click();
      await expect(trigger(page)).toContainText('Manaus (UTC−4)');
      await expect(saved(page)).toBeVisible();
      await page.reload();
      await expect(trigger(page)).toContainText('Manaus (UTC−4)');
      // Já no fuso do aparelho: o atalho some.
      await trigger(page).click();
      await expect(page.getByRole('option')).toHaveCount(4);
    });
  });

  test.describe('aparelho no mesmo fuso, ou fora da lista', () => {
    test.use({ timezoneId: 'America/Recife' });

    test('sem atalho quando o aparelho já está no fuso escolhido', async ({ page }) => {
      await open(page);
      await trigger(page).click();
      await expect(page.getByRole('option')).toHaveCount(4);
    });
  });

  test.describe('aparelho fora dos quatro', () => {
    test.use({ timezoneId: 'America/Sao_Paulo' });

    test('sem atalho (São Paulo não é uma das cidades da lista)', async ({ page }) => {
      await open(page);
      await trigger(page).click();
      await expect(page.getByRole('option')).toHaveCount(4);
    });
  });
});
