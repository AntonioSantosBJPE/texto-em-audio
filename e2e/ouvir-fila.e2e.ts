import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MINI, makePlayables, panel, queueItem, queueTitles } from './support/playlist';

test.setTimeout(90_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const URL_FILA = '/ouvir?embaralhar=nao';
const TITLES = ['Fila A', 'Fila B', 'Fila C'];

async function open(page: Parameters<typeof makePlayables>[0]) {
  await login(page);
  await makePlayables(
    page,
    TITLES.map((title) => ({ title, phase: 'done' })),
    longMp3('fila.mp3', 4),
  );
  await page.goto(URL_FILA);
  await expect(queueTitles(page)).toHaveText(TITLES);
}

test.describe('C-03: tirar da fila e reordenar', () => {
  test('o × tira o texto da prévia e a fila que toca é a editada', async ({ page }) => {
    await open(page);
    await queueItem(page, 'Fila B')
      .getByRole('button', { name: /^Tirar o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveText(['Fila A', 'Fila C']);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();
    await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Textos' }).click();
    await expect(MINI(page)).toContainText('Fila · 1/2');
    await MINI(page).getByRole('button', { name: 'Próximo' }).click();
    await expect(MINI(page)).toContainText('Fila · 2/2');
    await expect(MINI(page)).toContainText('Fila C');
  });

  test('teclado: Alt+↓ e Alt+↑ movem o item, o foco fica nele e a mudança é anunciada', async ({ page }) => {
    await open(page);
    const grip = queueItem(page, 'Fila A').getByRole('button', { name: /^Reordenar o texto/ });
    await grip.focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(queueTitles(page)).toHaveText(['Fila B', 'Fila A', 'Fila C']);
    await expect(queueItem(page, 'Fila A').getByRole('button', { name: /^Reordenar o texto/ })).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: /na posição 2 de 3$/ })).toBeVisible();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(queueTitles(page)).toHaveText(['Fila B', 'Fila C', 'Fila A']);
    await page.keyboard.press('Alt+ArrowUp');
    await expect(queueTitles(page)).toHaveText(['Fila B', 'Fila A', 'Fila C']);
    // Sem Alt a seta não move.
    await page.keyboard.press('ArrowDown');
    await expect(queueTitles(page)).toHaveText(['Fila B', 'Fila A', 'Fila C']);
  });

  test('mouse: arrastar um item para outra posição reordena, e "Tocar fila" segue a ordem nova', async ({ page }) => {
    await open(page);
    await queueItem(page, 'Fila C').dragTo(queueItem(page, 'Fila A'));
    await expect(queueTitles(page)).toHaveText(['Fila C', 'Fila A', 'Fila B']);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Fila C' })).toBeVisible();
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await expect(queueTitles(page)).toHaveText(['Fila C', 'Fila A', 'Fila B']);
  });

  test('com a fila tocando: a atual não tem × e tirar outro vale na hora sem parar o áudio', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByText('Tocando · 1 de 3')).toBeVisible();
    await expect(queueItem(page, 'Fila A').getByRole('button', { name: /^Tirar o texto/ })).toHaveCount(0);
    await queueItem(page, 'Fila B')
      .getByRole('button', { name: /^Tirar o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveText(['Fila A', 'Fila C']);
    await expect(panel(page).getByText('Tocando · 1 de 2')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
  });

  test('Embaralhar ligado e nada tocando: a alça fica desligada com a dica, o × segue valendo', async ({ page }) => {
    await login(page);
    await makePlayables(
      page,
      TITLES.map((title) => ({ title, phase: 'done' })),
    );
    await page.goto('/ouvir');
    await expect(page.getByText('Desligue Embaralhar para reordenar.')).toBeVisible();
    await expect(queueItem(page, 'Fila A').getByRole('button', { name: /^Reordenar o texto/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await queueItem(page, 'Fila A')
      .getByRole('button', { name: /^Tirar o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveCount(2);
  });
});
