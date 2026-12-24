import type { Page } from '@playwright/test';
import { formatTenths } from '../src/shared/lib/format-duration';
import { audioFixture } from './support/audio-files';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';

import { markFirst, openSecondTab, prepare, savedCount } from './support/marking';

const ALL: [number, number][] = [
  [0, 1200],
  [1200, 3600],
  [3600, 5700],
  [5700, 8300],
];
const MP3_NEW = audioFixture('exemplo-1.mp3', 'marcacao-2.mp3');

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const footerSave = (page: Page) => page.getByRole('button', { name: 'Salvar', exact: true });
const footerStatus = (page: Page) => page.locator('footer').getByRole('status');
const conflict = (page: Page) => page.getByRole('alert').filter({ hasText: 'Este texto foi salvo em outra aba.' });
const markedCount = async (title: string) => (await readTimings(title)).filter(([, end]) => end !== null).length;

test.describe('C-16: duas abas de verdade, marcando', () => {
  // As duas abas abrem o mesmo texto na mesma revisão; a primeira marca uma frase e salva; a segunda marca duas e salva.
  async function twoTabsMarking(page: Page, title: string) {
    const id = await prepare(page, title);
    const other = await openSecondTab(page, `/textos/${id}/editar?passo=3`);
    await markFirst(page, 1);
    await footerSave(page).click();
    await expect(footerStatus(page)).toHaveText('Salvo');
    const first = await readTimings(title);
    await markFirst(other, 2);
    await footerSave(other).click();
    await expect(conflict(other)).toBeVisible();
    await expect(footerStatus(other)).toHaveText('Mudanças não salvas');
    // O que a segunda aba marcou continua na tela, e o banco ainda tem só o da primeira.
    await savedCount(other, 2);
    expect(await readTimings(title)).toEqual(first);
    return { other, first };
  }

  test('"Carregar a versão salva": a segunda aba passa a mostrar a marcação da primeira', async ({ page }) => {
    const { other, first } = await twoTabsMarking(page, 'Conflito carregar');
    await other.getByRole('button', { name: 'Carregar a versão salva' }).click();
    await expect(conflict(other)).toBeHidden();
    await savedCount(other, 1);
    await expect(footerStatus(other)).toHaveText('Salvo');
    expect(await readTimings('Conflito carregar')).toEqual(first);
    expect(await markedCount('Conflito carregar')).toBe(1);
    await other.close();
  });

  test('"Salvar a minha": a marcação da segunda aba substitui a da primeira', async ({ page }) => {
    const { other, first } = await twoTabsMarking(page, 'Conflito minha');
    // As duas marcaram com o mesmo ritmo, e os fins podem sair iguais: a segunda avança o seu até a tela mostrar outro.
    const row = other.getByRole('button', { name: /Um\./ });
    await row.click();
    const shownEnd = async () => / – (\d+:\d{2}\.\d)/.exec((await row.textContent()) ?? '')?.[1];
    const firstEnd = formatTenths(first[0]?.[1] ?? 0);
    const later = async () => {
      const before = (await row.textContent()) ?? '';
      await other.getByRole('button', { name: 'Fim: mais 0,1 segundo' }).click();
      await expect(row).not.toHaveText(before);
    };
    // Um toque sempre muda o que se vê; se cair no da primeira, o segundo sai dele.
    await later();
    if ((await shownEnd()) === firstEnd) await later();
    const mine = await shownEnd();
    await other.getByRole('button', { name: 'Salvar a minha' }).click();
    await expect(conflict(other)).toBeHidden();
    await expect(footerStatus(other)).toHaveText('Salvo');
    await savedCount(other, 2);
    const after = await readTimings('Conflito minha');
    expect(await markedCount('Conflito minha')).toBe(2);
    expect(formatTenths(after[0]?.[1] ?? 0), 'o fim da frase 1 é o que a segunda aba mostrava').toBe(mine);
    await other.close();
  });
});

test.describe('C-16: o áudio é trocado de verdade em outra aba', () => {
  test('a outra aba salva o texto com marcações antigas: o texto fica, as marcações saem e o aviso aparece', async ({
    page,
  }) => {
    const id = await prepare(page, 'Áudio trocado', ALL);
    // A segunda aba abre antes da troca, com as quatro marcações do áudio antigo.
    const other = await openSecondTab(page, `/textos/${id}/editar`);
    await other.getByRole('textbox', { name: 'Título' }).fill('Título da outra aba');
    await other.locator('#wizard-step-3').click();
    await savedCount(other, 4);

    // Troca de verdade na primeira: pergunta, escolhe o arquivo e espera o envio terminar.
    await page.getByRole('button', { name: 'Trocar' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Trocar o áudio?' })).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Escolher arquivo' }).click();
    await (await chooser).setFiles(MP3_NEW);
    await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-2.mp3');
    await expect.poll(() => markedCount('Áudio trocado')).toBe(0);

    // A outra aba ajusta uma marcação antiga e salva.
    await other.getByRole('button', { name: /Dois\./ }).click();
    await other.getByRole('button', { name: 'Fim: mais 0,1 segundo' }).click();
    await footerSave(other).click();
    const notice = other.getByRole('alert').filter({ hasText: 'O áudio desta variante foi trocado em outra aba.' });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('as marcações eram do áudio antigo e foram descartadas');
    await expect(footerStatus(other)).toHaveText('Salvo');
    await savedCount(other, 0);

    await other.goto(`/textos/${id}/editar`);
    await expect(other.getByRole('textbox', { name: 'Título' })).toHaveValue('Título da outra aba');
    expect(await readTimings('Título da outra aba')).toEqual([
      [null, null],
      [null, null],
      [null, null],
      [null, null],
    ]);
    await other.close();
  });

  test('na mesma aba: pergunta antes, apaga ao terminar e não fala em "outra aba"', async ({ page }) => {
    await prepare(page, 'Mesma aba', ALL);
    await savedCount(page, 4);
    await page.getByRole('button', { name: 'Trocar' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Trocar o áudio?' });
    await expect(dialog).toContainText(
      'As marcações de 4 frases são deste áudio e somem quando o novo terminar de enviar.',
    );
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    expect(await markedCount('Mesma aba')).toBe(4);

    await page.getByRole('button', { name: 'Trocar' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Escolher arquivo' }).click();
    await (await chooser).setFiles(MP3_NEW);
    await expect(page.getByRole('group', { name: 'Áudio da variante' })).toContainText('marcacao-2.mp3');
    await savedCount(page, 0);
    await footerSave(page).click();
    await expect(footerStatus(page)).toHaveText('Salvo');
    await expect(page.getByText(/em outra aba/)).toHaveCount(0);
    expect(await markedCount('Mesma aba')).toBe(0);
  });
});

test.describe('C-16: sair sem salvar depois de marcar', () => {
  const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu lateral' });
  const ask = (page: Page) => page.getByRole('alertdialog', { name: 'Sair sem salvar?' });

  test('pelo link do menu lateral: pergunta, "Continuar editando" fica com as marcas, "Sair sem salvar" sai', async ({
    page,
  }) => {
    await prepare(page, 'Sair menu');
    await markFirst(page, 1);
    await menu(page).getByRole('link', { name: 'Ajustes' }).click();
    await expect(ask(page)).toBeVisible();
    await ask(page).getByRole('button', { name: 'Continuar editando' }).click();
    await expect(ask(page)).toBeHidden();
    await expect(page).toHaveURL(/modo=marcar/);
    await savedCount(page, 1);
    await menu(page).getByRole('link', { name: 'Ajustes' }).click();
    await ask(page).getByRole('button', { name: 'Sair sem salvar' }).click();
    await expect(page).toHaveURL(/\/ajustes$/);
    expect(await markedCount('Sair menu')).toBe(0);
  });

  test('pelo Voltar do navegador: o primeiro sai do modo sem perguntar, o segundo pergunta', async ({ page }) => {
    await prepare(page, 'Sair voltar');
    await page.goto('/textos');
    await page.getByRole('button', { name: 'Ações do texto Sair voltar' }).click();
    await page.getByRole('menuitem', { name: 'Áudio e marcação' }).click();
    await expect(page).toHaveURL(/passo=3$/);
    await markFirst(page, 1);
    await page.goBack();
    await expect(page).not.toHaveURL(/modo=marcar/);
    await expect(ask(page)).toHaveCount(0);
    await savedCount(page, 1);
    await page.goBack();
    await expect(ask(page)).toBeVisible();
    await ask(page).getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(/passo=3$/);
    await savedCount(page, 1);
    await page.goBack();
    await ask(page).getByRole('button', { name: 'Sair sem salvar' }).click();
    await expect(page).toHaveURL(/\/textos$/);
  });

  test('ao fechar a aba o navegador pergunta (beforeunload); salvo, não', async ({ page }) => {
    await prepare(page, 'Sair fechar');
    const asks = () =>
      page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    expect(await asks()).toBe(false);
    await markFirst(page, 1);
    expect(await asks()).toBe(true);
    // Fechar de verdade: o diálogo do navegador aparece e a aba continua aberta enquanto ninguém confirma.
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.type());
      void dialog.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => dialogs).toEqual(['beforeunload']);
    expect(page.isClosed()).toBe(false);
    await footerSave(page).click();
    await expect(footerStatus(page)).toHaveText('Salvo');
    expect(await asks()).toBe(false);
  });
});
