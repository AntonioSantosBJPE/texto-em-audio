import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { addListens, countListens, resetSettings, resetTexts, setPhase } from './support/db';
import { expect, test } from './support/fixtures';
import { counter, expectReady, playBtn } from './support/practice';
import {
  addVariant,
  checkAxeAndScroll,
  detailUrl,
  labelVariant,
  makeText,
  smallTouchTargets,
  variantIds,
} from './support/study';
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
const phaseCard = (page: Page) => page.getByRole('region', { name: 'Fase do texto' });
const practiceLink = (page: Page) => phaseCard(page).getByRole('link', { name: 'Praticar' });
const stat = (page: Page, label: string) =>
  page.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd');

test.describe('C-17: "Praticar" no Detalhe', () => {
  test('abre a variante que está na tela; fica na linha abaixo da ação principal, no computador e no celular', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Detalhe com Praticar', { sentences: 3, audio: true, timings: CLIPS });
    await addVariant('Detalhe com Praticar', 'Rápida', { sharedAudio: true });
    await labelVariant('Detalhe com Praticar', 0, 'Lenta');
    const [, second] = await variantIds('Detalhe com Praticar');

    await page.goto(detailUrl(id, second));
    const main = phaseCard(page).getByRole('button', { name: 'Começar a desvendar' });
    await expect(practiceLink(page)).toBeVisible();

    const desk = { main: await main.boundingBox(), practice: await practiceLink(page).boundingBox() };
    if (desk.main === null || desk.practice === null) throw new Error('sem caixa');
    // O Praticar é um dos dois outros modos, na linha abaixo da ação principal (protótipo 1.8), em qualquer largura.
    expect(desk.practice.y).toBeGreaterThanOrEqual(desk.main.y + desk.main.height);

    await page.setViewportSize({ width: 390, height: 844 });
    const phone = { main: await main.boundingBox(), practice: await practiceLink(page).boundingBox() };
    if (phone.main === null || phone.practice === null) throw new Error('sem caixa');
    expect(phone.practice.y).toBeGreaterThanOrEqual(phone.main.y + phone.main.height);
    expect(phone.practice.height).toBeGreaterThanOrEqual(44);
    await page.setViewportSize({ width: 1280, height: 800 });

    await practiceLink(page).click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/praticar\\?variante=${second}$`));
    // O título também está no Detalhe: o "Voltar ao texto" só existe no modo.
    await expect(page.getByRole('link', { name: 'Voltar ao texto' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Detalhe com Praticar', level: 1 })).toBeVisible();
    // A variante certa: a rápida (a segunda) não tem rótulo da primeira na linha de cima.
    await expect(page.getByText(/· Rápida/)).toBeVisible();
  });

  test('sem áudio: "Praticar" desligado, com o motivo, alcançável pelo teclado e sem levar a lugar nenhum', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Detalhe sem áudio', { sentences: 3, audio: false });
    await page.goto(detailUrl(id));
    const button = phaseCard(page).getByRole('button', { name: 'Praticar' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAccessibleDescription('Para praticar ou dominar, envie o áudio.');
    await expect(phaseCard(page).getByText('Para praticar ou dominar, envie o áudio.', { exact: true })).toBeVisible();
    await expect(practiceLink(page)).toHaveCount(0);
    await button.focus();
    await expect(button).toBeFocused();
    // Playwright espera um botão com aria-disabled ficar ativo; o clique é forçado de propósito.
    await button.click({ force: true });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
    await checkAxeAndScroll(page, 'Detalhe sem áudio');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTouchTargets(page)).toEqual([]);
  });
});

test.describe('C-13: contador de escutas no Detalhe', () => {
  test('zero mostra "0 escutas"; com escutas mostra o total; a divisão só aparece com duas fases', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Detalhe contador', { sentences: 3, audio: true, timings: CLIPS });
    await page.goto(detailUrl(id));
    await expect(stat(page, 'escutas')).toHaveText('0');

    await addListens('Detalhe contador', 1);
    await page.reload();
    await expect(stat(page, 'escuta')).toHaveText('1');

    await addListens('Detalhe contador', 22, 30);
    await page.reload();
    await expect(stat(page, 'escutas')).toHaveText('23');
    // Todas na fase "Novo": nada de divisão.
    await expect(page.getByText(/Novo: \d+/)).toHaveCount(0);

    await setPhase('Detalhe contador', 'practicing');
    await addListens('Detalhe contador', 3, 1);
    await page.reload();
    await expect(stat(page, 'escutas')).toHaveText('26');
    await expect(page.getByText('Novo: 23 · Praticar: 3', { exact: true })).toBeVisible();
    await checkAxeAndScroll(page, 'Detalhe com divisão');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await smallTouchTargets(page)).toEqual([]);
  });

  test('a escuta que sobe pela fila aparece no Detalhe aberto e, depois do envio, continua sendo uma só', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await page.addInitScript(TRACK_SOUND);
    await login(page);
    const id = await unravelText(page, 'Detalhe com fila', SHORT_CLIPS, SHORT_AUDIO);
    const isListen = (route: { request: () => { postData: () => string | null } }) =>
      route.request().postData()?.includes('listenedAt') === true;
    await page.route('**/_serverFn/**', (route) => (isListen(route) ? route.abort('failed') : route.continue()));

    await page.goto(`/textos/${id}/praticar`);
    await expectReady(page);
    await page.keyboard.press('+');
    await playBtn(page).click();
    await expect(playBtn(page)).toHaveAccessibleName('Pausar');
    await expect(playBtn(page)).toHaveAccessibleName('Tocar', { timeout: 20_000 });
    await expect(counter(page)).toHaveText(/^1\s*escuta/);

    // Volta pelo app, sem recarregar: o número é o do aparelho (a fila ainda não chegou ao servidor).
    await page.getByRole('link', { name: 'Voltar ao texto' }).click();
    await expect(stat(page, 'escuta')).toHaveText('1');
    expect(await countListens('Detalhe com fila')).toBe(0);

    await page.unroute('**/_serverFn/**');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => countListens('Detalhe com fila'), { timeout: 10_000 }).toBe(1);
    // Com o servidor confirmando e a consulta buscada de novo, o número segue 1 (nem 2 nem 0).
    await expect(stat(page, 'escuta')).toHaveText('1');
    await page.waitForLoadState('networkidle');
    await expect(stat(page, 'escuta')).toHaveText('1');
  });
});
