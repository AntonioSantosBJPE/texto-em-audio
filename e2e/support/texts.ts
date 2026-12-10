import { expect, type Page } from '@playwright/test';

export const EDIT_URL = /\/textos\/([0-9a-f-]{36})\/editar$/;

export async function addTag(page: Page, tag: string) {
  await page.getByRole('textbox', { name: 'Tags' }).fill(tag);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
}

// Cadastra um texto pela tela: título, até duas tags e frases já divididas. Devolve o ID.
export async function createText(
  page: Page,
  title: string,
  options: { body?: string; tag?: string; tag2?: string } = {},
): Promise<string> {
  await page.goto('/textos/novo');
  await page.getByRole('textbox', { name: 'Título' }).fill(title);
  if (options.tag !== undefined) await addTag(page, options.tag);
  if (options.tag2 !== undefined) await addTag(page, options.tag2);
  await page.getByRole('textbox', { name: 'Texto completo' }).fill(options.body ?? 'One. Two.');
  await page.getByRole('button', { name: 'Dividir em frases' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('status')).toHaveText('Salvo');
  return EDIT_URL.exec(page.url())?.[1] ?? '';
}
