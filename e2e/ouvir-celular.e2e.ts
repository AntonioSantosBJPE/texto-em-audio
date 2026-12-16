import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MINI, makePlayables, panel, queueItem, queueTitles } from './support/playlist';
import { smallTouchTargets } from './support/study';

test.setTimeout(90_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const nav = (page: Parameters<typeof makePlayables>[0]) => page.getByRole('navigation', { name: 'Barra inferior' });
// Os chips têm 32 px e área de toque ampliada por um pseudo-elemento (peça comum, como na lista de textos): ficam de fora.
const smallTargets = async (page: Parameters<typeof makePlayables>[0]) =>
  (await smallTouchTargets(page)).filter(
    (target) => !/^(Concluídos|Dominando|Praticando|Novo|Desvendando|# ?\w+)\d*:/.test(target),
  );
const TITLES = ['Cel A', 'Cel B', 'Cel C'];

async function open(page: Parameters<typeof makePlayables>[0]) {
  await login(page);
  await makePlayables(
    page,
    TITLES.map((title) => ({ title, phase: 'done' })),
    longMp3('celular.mp3', 4),
  );
  await page.goto('/ouvir?embaralhar=nao');
  await expect(queueTitles(page)).toHaveText(TITLES);
}

test.describe('C-09 e D14: Ouvir no celular (390 px)', () => {
  test('montagem: a barra "Tocar" vem depois das opções, os alvos de toque têm 44 px e não há rolagem lateral', async ({
    page,
  }) => {
    await open(page);
    const options = await page.getByRole('button', { name: 'Repetir a fila' }).boundingBox();
    const play = await page.getByRole('button', { name: 'Tocar', exact: true }).boundingBox();
    const firstItem = await queueItem(page, 'Cel A').boundingBox();
    expect(options && play && firstItem).toBeTruthy();
    if (options && play && firstItem) {
      expect(play.y).toBeGreaterThan(options.y);
      expect(play.y).toBeLessThan(firstItem.y);
    }
    expect(await smallTargets(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('"Tocar" abre a vista Tocando com o foco no título; "Minimizar" volta à montagem e o mini-player aparece', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Tocar', exact: true }).click();
    const view = panel(page);
    await expect(view.getByRole('heading', { level: 2, name: 'Cel A' })).toBeFocused();
    await expect(view).toContainText('1 de 3');
    await expect(MINI(page)).toBeHidden();
    await view.getByRole('button', { name: 'Minimizar' }).click();
    await expect(page.getByRole('button', { name: 'Tocar', exact: true })).toBeFocused();
    await expect(MINI(page)).toContainText('Fila · 1/3');
  });

  test('voltar à aba Ouvir com a playlist tocando reabre a vista Tocando; "Minimizar" mostra a montagem', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Tocar', exact: true }).click();
    await panel(page).getByRole('button', { name: 'Minimizar' }).click();
    await nav(page).getByRole('link', { name: 'Textos' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Textos' })).toBeVisible();
    await expect(MINI(page)).toContainText('Fila · 1/3');
    await nav(page).getByRole('link', { name: 'Ouvir' }).click();
    await expect(panel(page).getByRole('button', { name: 'Minimizar' })).toBeVisible();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Cel A' })).toBeVisible();
    await expect(MINI(page)).toBeHidden();
    // Os controles da vista cheia mexem na fila.
    await panel(page).getByRole('button', { name: 'Próximo texto' }).click();
    await expect(panel(page)).toContainText('2 de 3');
    await panel(page).getByRole('button', { name: 'Minimizar' }).click();
    await expect(page.getByRole('button', { name: 'Tocar', exact: true })).toBeVisible();
    await expect(queueItem(page, 'Cel B')).toHaveAttribute('aria-current', 'true');
  });

  test('sem playlist tocando, Ouvir abre na montagem', async ({ page }) => {
    await open(page);
    await nav(page).getByRole('link', { name: 'Textos' }).click();
    await nav(page).getByRole('link', { name: 'Ouvir' }).click();
    await expect(page.getByRole('button', { name: 'Tocar', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Minimizar' })).toHaveCount(0);
  });

  test('"editar": ×, subir e descer com alvos de 44 px reordenam e tiram da fila', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'editar' }).click();
    await queueItem(page, 'Cel C')
      .getByRole('button', { name: /^Subir o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveText(['Cel A', 'Cel C', 'Cel B']);
    await queueItem(page, 'Cel A')
      .getByRole('button', { name: /^Descer o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveText(['Cel C', 'Cel A', 'Cel B']);
    expect(await smallTargets(page)).toEqual([]);
    await queueItem(page, 'Cel B')
      .getByRole('button', { name: /^Tirar o texto/ })
      .click();
    await expect(queueTitles(page)).toHaveText(['Cel C', 'Cel A']);
    await page.getByRole('button', { name: 'concluir' }).click();
    await page.getByRole('button', { name: 'Tocar', exact: true }).click();
    await expect(panel(page).getByRole('heading', { level: 2, name: 'Cel C' })).toBeVisible();
  });
});
