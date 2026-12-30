import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { counter, dominateUrl, expectReady, playBtn, repeatStatus } from './support/practice';
import { checkAxeAndScroll, detailUrl, makeText, smallTouchTargets } from './support/study';
import { CLIPS, SHORT_AUDIO, SHORT_CLIPS, TRACK_SOUND, unravelText } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;

async function open(page: Page, title: string, query: string, short = false) {
  await page.addInitScript(TRACK_SOUND);
  await login(page);
  const id = await unravelText(page, title, short ? SHORT_CLIPS : CLIPS, short ? SHORT_AUDIO : true);
  await setPhase(title, 'mastering');
  await page.goto(dominateUrl(id, query));
  await expectReady(page);
  return id;
}

async function targetsAt390(page: Page, label: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await smallTouchTargets(page), label).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });
}

test.describe('C-17: foco, anúncios e idioma', () => {
  test('escuta nova e "Pronto" saem em role=status e o título leva o idioma do texto', async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 'Dominar anúncios', 'repetir=1', true);
    await expect(page.getByRole('heading', { level: 1, name: 'Dominar anúncios' })).toHaveAttribute('lang', 'en');
    await expect(counter(page)).toHaveText(/^0\s*escuta/);
    await page.keyboard.press('+');
    await playBtn(page).click();
    await expect(counter(page)).toHaveText(/^1\s*escuta/, { timeout: 20_000 });
    await expect(page.getByRole('status').filter({ hasText: /^Pronto: 1 de 1 vez\./ })).toBeVisible();
  });

  test('o foco volta a "Mudar de fase" ao fechar o painel aberto a partir do Detalhe', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Dominar painel', { sentences: 2, audio: true });
    await setPhase('Dominar painel', 'mastering');
    await page.goto(detailUrl(id));
    const open = page.getByRole('button', { name: 'Mudar de fase' });
    await open.click();
    const panel = page.getByRole('dialog', { name: 'Mudar de fase' });
    await expect(panel).toBeVisible();
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(open).toBeFocused();
  });
});

test.describe('C-18: axe, toque e rolagem', () => {
  test('N tocando, fim por N e X minutos: axe claro e escuro, 44 px, sem rolagem horizontal', async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, 'Dominar axe', 'repetir=1');
    await checkAxeAndScroll(page, 'parado');
    await targetsAt390(page, 'parado');
    await page.keyboard.press('+');
    await playBtn(page).click();
    await expect(repeatStatus(page)).toHaveText('vez 1 de 1');
    await checkAxeAndScroll(page, 'tocando');
    await expect(page.getByRole('status').filter({ hasText: /^Pronto/ })).toBeVisible({ timeout: 20_000 });
    await checkAxeAndScroll(page, 'fim por N');
    await targetsAt390(page, 'fim por N');

    await page.goto(dominateUrl(page.url().split('/')[4] ?? '', 'minutos=15'));
    await expectReady(page);
    await expect(page.getByRole('button', { name: 'X minutos' })).toHaveAttribute('aria-pressed', 'true');
    await checkAxeAndScroll(page, 'X minutos');
    await targetsAt390(page, 'X minutos');
  });

  test('sem áudio e falha ao tocar: axe e toque', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Dominar sem áudio', { sentences: 2 });
    await setPhase('Dominar sem áudio', 'mastering');
    await page.goto(dominateUrl(id));
    await expect(page.getByText('Para ouvir no Dominar, envie o áudio.')).toBeVisible();
    await checkAxeAndScroll(page, 'sem áudio');
    await targetsAt390(page, 'sem áudio');

    await page.addInitScript(TRACK_SOUND);
    const withAudio = await unravelText(page, 'Dominar falha', CLIPS);
    await setPhase('Dominar falha', 'mastering');
    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('variantIds') === true ? route.abort('failed') : route.continue(),
    );
    await page.goto(dominateUrl(withAudio));
    await expect(page.getByRole('alert')).toContainText('Não foi possível tocar');
    await checkAxeAndScroll(page, 'falha');
    await targetsAt390(page, 'falha');
    await page.unroute('**/_serverFn/**');
  });
});
