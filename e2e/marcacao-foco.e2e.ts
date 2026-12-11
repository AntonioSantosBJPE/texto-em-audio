import type { Locator, Page } from '@playwright/test';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { enterMarking, mainButton, prepare, savedCount, waitAudio } from './support/marking';

const ALLOW = /Failed to load resource|net::ERR|MEDIA_ELEMENT_ERROR|Failed to fetch/;
const A: [number, number][] = [
  [0, 1200],
  [1200, 3600],
  [3600, 5700],
];

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

// Foco e Enter pelo teclado: é assim que a pessoa que não usa o mouse chega a cada botão.
async function press(button: Locator) {
  await button.focus();
  await expect(button).toBeFocused();
  await button.page().keyboard.press('Enter');
}
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('C-21: o foco não se perde', () => {
  test('entrar, desfazer (inclusive quando o botão se desliga), pausar e sair', async ({ page }) => {
    await prepare(page, 'Foco 1');
    await press(page.locator('#mark-enter'));
    await expect(page).toHaveURL(/modo=marcar/);
    await expect(mainButton(page)).toBeFocused();

    await page.keyboard.press('Space');
    await waitAudio(page, 1.5);
    await page.keyboard.press('Space');
    await savedCount(page, 1);

    // Desfazer a única marca desliga o botão: o foco tem de ficar nele.
    const undo = tool(page, 'Desfazer');
    await press(undo);
    await savedCount(page, 0);
    await expect(undo).toHaveAttribute('aria-disabled', 'true');
    await expect(undo).toBeFocused();

    // Pausar desliga o botão ao pausar.
    const pause = tool(page, 'Pausar');
    await expect(pause).not.toHaveAttribute('aria-disabled', 'true');
    await press(pause);
    await expect(pause).toHaveAttribute('aria-disabled', 'true');
    await expect(pause).toBeFocused();

    await press(page.getByRole('button', { name: 'Voltar ao passo 3' }));
    await expect(page).not.toHaveURL(/modo=marcar/);
    await expect(page.locator('#mark-enter')).toBeFocused();
  });

  test('completar, salvar e sair, recomeçar no passo 3 (cancelar e confirmar)', async ({ page }) => {
    await prepare(page, 'Foco 2', [...A, null]);
    await press(page.locator('#mark-enter'));
    await expect(mainButton(page)).toBeFocused();
    await page.keyboard.press('Space');
    await waitAudio(page, 6.1);
    await page.keyboard.press('Space');
    await expect(mainButton(page)).toHaveText('Salvar marcações');
    await expect(mainButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).not.toHaveURL(/modo=marcar/);
    await expect(page.locator('#mark-restart')).toBeFocused();

    // Cancelar devolve o foco ao botão que abriu a pergunta.
    await press(page.locator('#mark-restart'));
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#mark-restart')).toBeFocused();

    // Confirmar apaga e leva o foco ao botão que toma o lugar dele.
    await press(page.locator('#mark-restart'));
    await press(dialog.getByRole('button', { name: 'Recomeçar' }));
    await savedCount(page, 0);
    await expect(page.locator('#mark-enter')).toBeFocused();
  });

  test('recomeçar dentro da marcação: cancelar volta ao botão; confirmar vai ao botão principal', async ({ page }) => {
    await prepare(page, 'Foco 3', A);
    await press(page.locator('#mark-enter'));
    await expect(mainButton(page)).toBeFocused();
    const restart = tool(page, 'Recomeçar');
    await press(restart);
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await press(dialog.getByRole('button', { name: 'Cancelar' }));
    await expect(dialog).toBeHidden();
    await expect(restart).toBeFocused();
    await savedCount(page, 3);

    await press(restart);
    await press(dialog.getByRole('button', { name: 'Recomeçar' }));
    await savedCount(page, 0);
    await expect(mainButton(page)).toBeFocused();
    await expect(mainButton(page)).toContainText('Começar');
  });

  test('falha ao tocar: o foco fica no botão, que vira "Tentar de novo" e volta a tocar', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await prepare(page, 'Foco 4', A);
    await page.route(
      (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
      (route) => route.abort('connectionfailed'),
    );
    await press(page.locator('#mark-enter'));
    await expect(page.getByRole('alert')).toContainText('Não foi possível tocar o áudio.');
    await expect(mainButton(page)).toHaveText('Tentar de novo');
    await expect(mainButton(page)).toBeFocused();
    await page.unrouteAll();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(mainButton(page)).toBeFocused();
  });
});

// O que um leitor de tela falaria: o que aparece ou muda dentro de uma região viva.
async function watchAnnouncements(page: Page) {
  await page.evaluate(() => {
    const said = new Set<string>();
    (window as unknown as { __said: Set<string> }).__said = said;
    const live = '[role=status], [role=alert], [role=log], [aria-live]:not([aria-live=off])';
    const read = () => {
      for (const node of document.querySelectorAll(live)) {
        // O que está escondido (a tela do passo 3 por trás da marcação) não é falado.
        const text = node.checkVisibility() ? node.textContent?.trim() : '';
        if (text) said.add(text);
      }
    };
    read();
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}
const said = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __said: Set<string> }).__said].sort((a, b) => a.localeCompare(b)));
// O estado do Salvar (rodapé) não é marca: muda uma vez, ao sujar o texto.
const SAVE_STATE = new Set(['Salvo', 'Mudanças não salvas', 'Salvando…', 'Não foi possível salvar']);

test.describe('C-21: o que é anunciado', () => {
  test('as marcas não são anunciadas; o fim, a falta e a falha são', async ({ page, consoleGuard }) => {
    consoleGuard.allow(ALLOW);
    // As duas primeiras marcas já vêm do banco (o que se prova é o que é falado, não o tempo de marcá-las); a terceira é ao vivo.
    await prepare(page, 'Anúncios', [A[0] ?? [0, 1200], A[1] ?? [1200, 3600], null, null]);
    await enterMarking(page, 'Continuar da frase 3');
    await watchAnnouncements(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 5.8);
    await page.keyboard.press('Space'); // marca a frase 3
    await savedCount(page, 3);
    expect(
      (await said(page)).filter((text) => !SAVE_STATE.has(text)),
      'marcas não são faladas',
    ).toEqual([]);

    // A frase 4 é a última: o fim do áudio a fecha, e a tela fala disso.
    await expect(page.getByText('Todas as frases marcadas.')).toBeVisible({ timeout: 15_000 });
    expect((await said(page)).filter((text) => !SAVE_STATE.has(text))).toEqual([
      'Todas as frases marcadas. Ouça alguns trechos para conferir e salve.',
    ]);

    // Faltaram duas ou mais: a tela avisa quantas.
    await page.keyboard.press('z');
    await page.keyboard.press('z');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(page.getByRole('alert')).toContainText('O áudio acabou e 2 frases ficaram sem marcar.', {
      timeout: 15_000,
    });
    expect((await said(page)).some((text) => text.startsWith('O áudio acabou e 2 frases'))).toBe(true);

    // Falha ao tocar.
    await page.route(
      (url) => url.origin !== new URL(page.url()).origin && url.pathname.includes('/audio/'),
      (route) => route.abort('connectionfailed'),
    );
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('Não foi possível tocar o áudio.');
  });
});
