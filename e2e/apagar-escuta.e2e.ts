import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import {
  addListens,
  addStudySession,
  countArchived,
  countListens,
  countPhaseChanges,
  countTexts,
  resetSettings,
  resetTexts,
} from './support/db';
import { expect, test } from './support/fixtures';
import { expectReady, playBtn, practiceUrl } from './support/practice';
import { detailUrl, makeText } from './support/study';
import { createText } from './support/texts';
import { CLIPS, SHORT_AUDIO, SHORT_CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const REASON = 'Tem histórico de estudo. Dá para arquivar.';
const REFUSED = 'Este texto ganhou histórico de estudo e não pode mais ser apagado. Dá para arquivar.';
const actions = (page: Page, title: string) => page.getByRole('button', { name: `Ações do texto ${title}` });

test.describe('C-15: apagar só sem escuta', () => {
  test('com escuta o "Apagar" fica desligado no menu, com o motivo, e clicar nele não abre diálogo', async ({
    page,
  }) => {
    await login(page);
    await unravelText(page, 'Apagar com escuta', CLIPS);
    await addListens('Apagar com escuta', 2);
    await page.goto('/textos');
    await actions(page, 'Apagar com escuta').click();
    const apagar = page.getByRole('menuitem', { name: 'Apagar' });
    await expect(apagar).toHaveAttribute('aria-disabled', 'true');
    await expect(apagar).toHaveAccessibleDescription(REASON);
    await expect(page.getByText(REASON, { exact: true })).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await apagar.click({ force: true });
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    expect(await countTexts()).toBe(1);
  });

  test('escuta gravada em outra aba com o diálogo aberto: o servidor recusa, o texto fica e dá para arquivar', async ({
    page,
    context,
  }) => {
    await context.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Apagar em duas abas', SHORT_CLIPS, SHORT_AUDIO);
    await page.goto('/textos');
    await actions(page, 'Apagar em duas abas').click();
    // Sem escuta ainda: o item está ligado e o diálogo abre.
    await expect(page.getByRole('menuitem', { name: 'Apagar' })).not.toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();

    // A outra aba escuta o texto até o fim, de verdade.
    const other = await context.newPage();
    await other.goto(practiceUrl(id));
    await expectReady(other);
    await other.keyboard.press('+');
    await playBtn(other).click();
    await expect(playBtn(other)).toHaveAccessibleName('Pausar');
    await expect(playBtn(other)).toHaveAccessibleName('Tocar', { timeout: 20_000 });
    await expect.poll(() => countListens('Apagar em duas abas'), { timeout: 10_000 }).toBe(1);

    await dialog.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(REFUSED);
    await expect(dialog.getByRole('button', { name: 'Apagar texto' })).toHaveCount(0);
    expect(await countTexts()).toBe(1);
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);

    // O foco continua dentro do diálogo e "Arquivar" tira o texto da lista.
    await expect(dialog.getByRole('button', { name: 'Fechar' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Arquivar' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Apagar em duas abas' })).toHaveCount(0);
    await expect.poll(countArchived).toBe(1);
    expect(await countTexts()).toBe(1);
  });

  test('mudança de fase em outra aba com o diálogo aberto: o servidor recusa e o texto fica', async ({
    page,
    context,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Apagar com fase', { sentences: 2 });
    await page.goto('/textos');
    await actions(page, 'Apagar com fase').click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();

    const other = await context.newPage();
    await other.goto(detailUrl(id));
    await other.getByRole('button', { name: 'Começar a desvendar' }).click();
    await expect(other).toHaveURL(new RegExp(`/textos/${id}/desvendar`));
    await expect.poll(() => countPhaseChanges('Apagar com fase')).toBe(1);

    await dialog.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(REFUSED);
    expect(await countTexts()).toBe(1);
  });

  test('"Fechar" deixa o texto na lista e o menu passa a mostrar o "Apagar" desligado, sem recarregar', async ({
    page,
    context,
  }) => {
    await login(page);
    await createText(page, 'Apagar fechar');
    await page.goto('/textos');
    await actions(page, 'Apagar fechar').click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    const dialog = page.getByRole('alertdialog');
    await addListens('Apagar fechar', 1);
    await dialog.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(REFUSED);
    await dialog.getByRole('button', { name: 'Fechar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(actions(page, 'Apagar fechar')).toBeFocused();
    await actions(page, 'Apagar fechar').click();
    await expect(page.getByRole('menuitem', { name: 'Apagar' })).toHaveAttribute('aria-disabled', 'true');
    void context;
  });

  test('com sessão de estudo o "Apagar" fica desligado no menu, com o motivo (C-07)', async ({ page }) => {
    await login(page);
    await createText(page, 'Apagar com sessão');
    await addStudySession('Apagar com sessão', 60, 'practice');
    await page.goto('/textos');
    await actions(page, 'Apagar com sessão').click();
    const apagar = page.getByRole('menuitem', { name: 'Apagar' });
    await expect(apagar).toHaveAttribute('aria-disabled', 'true');
    await expect(apagar).toHaveAccessibleDescription(REASON);
    await apagar.click({ force: true });
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await countTexts()).toBe(1);
  });

  test('sessão gravada com o diálogo aberto: o servidor recusa e o texto fica (C-07)', async ({ page }) => {
    await login(page);
    await createText(page, 'Apagar sessão em voo');
    await page.goto('/textos');
    await actions(page, 'Apagar sessão em voo').click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await addStudySession('Apagar sessão em voo', 45, 'master');
    await dialog.getByRole('button', { name: 'Apagar texto' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(REFUSED);
    expect(await countTexts()).toBe(1);
  });

  test('sem escuta o apagar continua como antes', async ({ page }) => {
    await login(page);
    await createText(page, 'Apagar sem escuta');
    await page.goto('/textos');
    await actions(page, 'Apagar sem escuta').click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Apagar texto' }).click();
    await expect(page.getByRole('heading', { name: 'Apagar sem escuta' })).toHaveCount(0);
    await expect.poll(countTexts).toBe(0);
  });
});
