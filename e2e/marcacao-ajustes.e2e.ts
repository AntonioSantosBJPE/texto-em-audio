import type { Page } from '@playwright/test';
import { readTimings, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { enterMarking, prepare, savedCount, waitAudio } from './support/marking';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu lateral' });
const footerSave = (page: Page) => page.getByRole('button', { name: 'Salvar', exact: true });

// O instante de cada toque, lido na fase de captura, com a velocidade do áudio (como no C-12).
async function recordTaps(page: Page) {
  await page.evaluate(() => {
    const el = (window as unknown as { __audios: HTMLAudioElement[] }).__audios[0];
    const taps: { t: number; rate: number }[] = [];
    (window as unknown as { __taps: typeof taps }).__taps = taps;
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.code === 'Space' && !event.repeat)
          taps.push({ t: el?.currentTime ?? 0, rate: el?.playbackRate ?? 1 });
      },
      true,
    );
  });
}

test.describe('C-20: o desconto do toque em Ajustes vale para a marca seguinte', () => {
  test('mudar de 150 para 400 ms muda a próxima marca e deixa a existente como está, indo a Ajustes e voltando sem recarregar', async ({
    page,
  }) => {
    await prepare(page, 'Desconto');
    await enterMarking(page);
    await recordTaps(page);
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 1.3);
    await page.keyboard.press('Space'); // marca 1, com 150 ms
    await page.getByRole('button', { name: 'Pausar' }).click();
    await footerSave(page).click();
    await expect(page.locator('footer').getByRole('status')).toHaveText('Salvo');
    const first = await readTimings('Desconto');
    await page.getByRole('button', { name: 'Voltar ao passo 3' }).click();

    // Ajustes, sem recarregar: o stepper vai de 150 a 400 e o aviso de salvo confirma.
    await menu(page).getByRole('link', { name: 'Ajustes' }).click();
    const offset = page.getByRole('group', { name: 'Desconto do toque' });
    await expect(offset).toContainText('150 ms');
    for (let click = 0; click < 10; click++)
      // biome-ignore lint/performance/noAwaitInLoops: um clique de cada vez, como a pessoa
      await offset.getByRole('button', { name: 'Mais' }).click();
    await expect(offset).toContainText('400 ms');
    await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
    await page.goBack();
    await expect(page).toHaveURL(/passo=3$/);

    await enterMarking(page, 'Continuar da frase 2');
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await waitAudio(page, 3.7);
    await page.keyboard.press('Space'); // marca 2, com 400 ms
    await page.getByRole('button', { name: 'Pausar' }).click();
    await footerSave(page).click();
    await expect(page.locator('footer').getByRole('status')).toHaveText('Salvo');

    const taps = await page.evaluate(() => (window as unknown as { __taps: { t: number; rate: number }[] }).__taps);
    const [, mark1, , mark2] = taps;
    const after = await readTimings('Desconto');
    expect(after[0], 'a marca existente não se mexe').toEqual(first[0]);
    const drift1 = (after[0]?.[1] ?? 0) - ((mark1?.t ?? 0) * 1000 - 150);
    const drift2 = (after[1]?.[1] ?? 0) - ((mark2?.t ?? 0) * 1000 - 400);
    // biome-ignore lint/suspicious/noConsole: a medição vai para o tasks.md
    console.log(`desconto: desvio da marca 1 (150 ms) ${drift1.toFixed(1)}; da marca 2 (400 ms) ${drift2.toFixed(1)}`);
    expect(Math.abs(drift1)).toBeLessThan(50);
    expect(Math.abs(drift2)).toBeLessThan(50);
    // Se o desconto antigo valesse, a marca 2 cairia 250 ms depois do esperado.
    await page.reload();
    await savedCount(page, 2);
  });
});

test.describe('C-20: a lista se atualiza depois de salvar a marcação', () => {
  test('navegando pelo menu, sem recarregar, o cartão sai de "falta marcação"', async ({ page }) => {
    await prepare(page, 'Lista viva', [[0, 1200], [1200, 3600], [3600, 5700], null]);
    await page.goto('/textos');
    const card = page.getByRole('listitem').filter({ hasText: 'Lista viva' });
    await expect(card).toContainText('Incompleto · falta marcação');
    await card.getByRole('link', { name: 'Lista viva' }).click();
    await page.getByRole('link', { name: 'Marcar frases' }).click();
    await enterMarking(page, 'Continuar da frase 4');
    await page.getByRole('button', { name: '1×' }).click();
    await page.keyboard.press('Space');
    await expect(page.getByText('Todas as frases marcadas.')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Salvar marcações' }).click();
    await expect(page).not.toHaveURL(/modo=marcar/);
    await menu(page).getByRole('link', { name: 'Textos' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Lista viva' })).not.toContainText('falta marcação');
    await expect(page.getByRole('listitem').filter({ hasText: 'Lista viva' })).not.toContainText('Incompleto');
  });
});
