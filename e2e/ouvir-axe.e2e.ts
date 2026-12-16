import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { makePlayables, panel } from './support/playlist';
import { checkAxeAndScroll } from './support/study';

test.setTimeout(120_000);
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function seed(page: Page) {
  await login(page);
  await makePlayables(
    page,
    [
      { title: 'Axe A', phase: 'done', tag: 'viagem' },
      { title: 'Axe B', phase: 'mastering', tag: 'casa' },
      { title: 'Axe C', phase: 'practicing', tag: 'viagem' },
    ],
    longMp3('axe.mp3', 3),
  );
}

test.describe('C-09: axe e rolagem nas telas de Ouvir (claro e escuro, 1280 e 390 px)', () => {
  test('montagem por fase, por tags e escolhendo textos', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?embaralhar=nao');
    await expect(page.getByRole('list', { name: 'Fila' })).toBeVisible();
    await checkAxeAndScroll(page, 'Ouvir por fase');
    await page.goto('/ouvir?modo=tags&tags=viagem');
    await expect(page.getByRole('button', { name: /^# viagem/, pressed: true })).toBeVisible();
    await checkAxeAndScroll(page, 'Ouvir por tags');
    await page.goto('/ouvir?modo=textos&textos=1,3');
    await expect(page.getByRole('checkbox').first()).toBeVisible();
    await checkAxeAndScroll(page, 'Ouvir escolhendo textos');
  });

  test('vazio', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?fases=');
    await expect(page.getByText('Nenhum texto nessa seleção.')).toBeVisible();
    await checkAxeAndScroll(page, 'Ouvir vazio');
  });

  test('tocando: o painel do computador, com a fila destacada', async ({ page }) => {
    await seed(page);
    await page.goto('/ouvir?embaralhar=nao');
    await page.getByRole('button', { name: 'Tocar fila' }).click();
    await expect(panel(page).getByRole('button', { name: 'Pausar' })).toBeVisible();
    await checkAxeAndScroll(page, 'Ouvir tocando');
  });

  test('tocando: a vista cheia do celular', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page);
    await page.goto('/ouvir?embaralhar=nao');
    await page.getByRole('button', { name: 'Tocar', exact: true }).click();
    await expect(panel(page).getByRole('button', { name: 'Minimizar' })).toBeVisible();
    for (const dark of [false, true]) {
      // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, um tema por vez
      await page.evaluate((on) => document.documentElement.classList.toggle('dark', on), dark);
      expect(await axeViolations(page), dark ? 'escuro' : 'claro').toEqual([]);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
