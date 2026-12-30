import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { audioState, expectReady, practiceUrl, speedBtn } from './support/practice';
import { checkAxeAndScroll, smallTouchTargets } from './support/study';
import { CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetSettings();
  await resetTexts();
});
test.afterEach(async () => {
  await resetSettings();
  await resetTexts();
});

const rate = (page: Page) => page.getByRole('group', { name: 'Velocidade padrão' });
const pick = (page: Page, label: string) => rate(page).getByRole('button', { name: label, exact: true });
const goal = (page: Page) => page.getByRole('group', { name: 'Meta diária' });

async function open(page: Page) {
  await page.goto('/ajustes');
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
}

test.describe('C-16: velocidade padrão', () => {
  test('as cinco velocidades, 1× marcada de início; escolher salva sozinho e continua depois de recarregar', async ({
    page,
  }) => {
    await login(page);
    await open(page);
    await expect(rate(page).getByRole('button')).toHaveText(['0,5×', '0,75×', '0,9×', '1×', '1,25×']);
    await expect(pick(page, '1×')).toHaveAttribute('aria-pressed', 'true');
    await pick(page, '0,75×').click();
    await expect(pick(page, '0,75×')).toHaveAttribute('aria-pressed', 'true');
    await expect(pick(page, '1×')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Alterações salvas')).toBeVisible();
    // Clicar na escolhida de novo não deixa o grupo sem nenhuma.
    await pick(page, '0,75×').click();
    await expect(pick(page, '0,75×')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(pick(page, '0,75×')).toHaveAttribute('aria-pressed', 'true');
  });

  test('o próximo Praticar abre na velocidade escolhida; mudar lá não muda em Ajustes', async ({ page }) => {
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Velocidade padrão', CLIPS);
    await open(page);
    await pick(page, '0,75×').click();
    await expect(page.getByText('Alterações salvas')).toBeVisible();

    await page.goto(practiceUrl(id));
    await expectReady(page);
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 0,75×');
    await expect.poll(async () => (await audioState(page)).rate).toBe(0.75);

    await speedBtn(page).click();
    await page.getByRole('menuitemradio', { name: '1,25×' }).click();
    await expect(speedBtn(page)).toHaveAccessibleName('Velocidade 1,25×');
    await open(page);
    await expect(pick(page, '0,75×')).toHaveAttribute('aria-pressed', 'true');
  });

  test('duas abas: mudar a meta na aba desatualizada não desfaz a velocidade; a última escolha de velocidade vale', async ({
    page,
    context,
  }) => {
    await login(page);
    await open(page);
    const stale = await context.newPage();
    await open(stale);

    await pick(page, '1,25×').click();
    await expect(page.getByText('Alterações salvas')).toBeVisible();

    // A aba parada ainda mostra 1× e muda só a meta: o envio leva só a meta.
    await expect(pick(stale, '1×')).toHaveAttribute('aria-pressed', 'true');
    await goal(stale).getByRole('button', { name: 'Mais' }).click();
    await expect(goal(stale)).toContainText('25 min');
    await expect(stale.getByText('Alterações salvas')).toBeVisible();
    await stale.reload();
    await expect(pick(stale, '1,25×')).toHaveAttribute('aria-pressed', 'true');
    await expect(goal(stale)).toContainText('25 min');

    await pick(stale, '0,5×').click();
    await expect(stale.getByText('Alterações salvas')).toBeVisible();
    await page.reload();
    await expect(pick(page, '0,5×')).toHaveAttribute('aria-pressed', 'true');
    await expect(goal(page)).toContainText('25 min');
  });

  test('axe claro e escuro, sem rolagem horizontal e toque de 44 px no celular', async ({ page }) => {
    await login(page);
    await open(page);
    await checkAxeAndScroll(page, 'ajustes com velocidade');
    await page.setViewportSize({ width: 390, height: 844 });
    // Só a velocidade é desta entrega; os outros controles de Ajustes (36 px) são de antes.
    const own = (await smallTouchTargets(page)).filter((t) => /^(0,5|0,75|0,9|1|1,25)×:/.test(t));
    expect(own).toEqual([]);
    const boxes = await Promise.all((await rate(page).getByRole('button').all()).map((button) => button.boundingBox()));
    expect(boxes.map((box) => box?.height ?? 0).every((height) => height >= 43.5)).toBe(true);
  });
});
