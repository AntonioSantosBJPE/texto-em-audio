import type { Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { addListens } from './support/db';
import { expect, test } from './support/fixtures';
import { makePlayables } from './support/playlist';
import { resetHistory, seedHistory } from './support/progress';
import { lastStamp, nextStamp, sideLink, stampDialog, threeStampsHistory } from './support/stamps';
import { detailUrl, makeText, patchText } from './support/study';
import { goalBand } from './support/today-goal';

test.setTimeout(60_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const anyDialog = (page: Page) => page.getByRole('dialog');
// A faixa da meta (4 s) vem antes da janela.
const SEVEN = 'Sete dias de ofensiva';

test.describe('3.2 C-07: janela do carimbo novo', () => {
  test('concluir um texto pela tela e voltar à Hoje abre a janela; Esc fecha e o foco vai ao conteúdo', async ({
    page,
  }) => {
    await login(page);
    const { id } = await makeText(page, 'Carimbo Concluir', { sentences: 2, audio: true });
    await patchText('Carimbo Concluir', { phase: 'mastering' });
    await page.goto(detailUrl(id));
    await page.getByRole('region', { name: 'Fase do texto' }).getByRole('button', { name: 'Mudar de fase' }).click();
    const panel = page.getByRole('dialog', { name: 'Mudar de fase' });
    await expect(panel).toBeVisible();
    // O rádio é `sr-only`: no meio do zoom de entrada o Playwright o dá como fora da tela.
    await animationsSettled(page);
    await panel.getByRole('radio', { name: /95%/ }).check({ force: true });
    await panel.getByRole('button', { name: 'Concluir texto' }).click();
    await expect(panel).toHaveCount(0);

    await sideLink(page, 'Hoje').click();
    const dialog = stampDialog(page, 'Primeiro texto concluído');
    await expect(dialog).toContainText('Carimbo novo');
    await expect(dialog.getByRole('button', { name: 'Continuar' })).toBeFocused();
    await expect(dialog.getByText(/^e mais/)).toHaveCount(0);
    expect(await axeViolations(page, { popupOpen: true })).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
    await expect(lastStamp(page)).toContainText('Primeiro texto concluído');
  });

  test('vários de uma vez: a faixa antes, uma janela só, e nunca mais na conta, em outro aparelho também', async ({
    page,
    browser,
  }) => {
    await seedHistory(threeStampsHistory());
    await login(page);
    await expect(goalBand(page)).toBeVisible();
    await expect(anyDialog(page)).toHaveCount(0);
    const dialog = stampDialog(page, SEVEN);
    await expect(dialog).toContainText('e mais 2 carimbos', { timeout: 10_000 });
    await expect(goalBand(page)).toHaveCount(0);
    await expect(anyDialog(page)).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Continuar' }).click();
    await expect(dialog).toHaveCount(0);

    const other = await browser.newContext();
    try {
      const second = await other.newPage();
      await login(second);
      await expect(lastStamp(second)).toContainText(SEVEN);
      // A janela só abre depois de a faixa deste aparelho aparecer e sair.
      await expect(goalBand(second)).toBeVisible();
      await expect(goalBand(second)).toHaveCount(0, { timeout: 10_000 });
      // Sem carimbo por ver nada é pedido nem muda na tela: não há sinal a esperar. A janela sairia no quadro seguinte
      // ao fim da faixa, mais uma ida ao servidor.
      await second.waitForTimeout(1500);
      expect(await second.getByRole('dialog').count()).toBe(0);
    } finally {
      await other.close();
    }
  });

  test('reduzir movimento: o carimbo aparece sem animação', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedHistory(threeStampsHistory());
    await login(page);
    const dialog = stampDialog(page, SEVEN);
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    const names = await dialog.locator('.animate-stamp').evaluate((node) => getComputedStyle(node).animationName);
    expect(names).toBe('none');
  });

  test('com a playlist tocando não abre; fica para a próxima vez que a Hoje abrir', async ({ page }) => {
    await login(page);
    await makePlayables(page, [{ title: 'Carimbo Toca', phase: 'done' }], longMp3('carimbo.mp3', 20));
    await page.goto('/');
    await page.getByRole('button', { name: 'Tocar a revisão' }).click();
    await expect(page.getByRole('button', { name: 'Pausar a revisão' })).toBeVisible();
    await sideLink(page, 'Textos').click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    await addListens('Carimbo Toca', 100);

    await sideLink(page, 'Hoje').click();
    // O cartão com o carimbo prova que a conferência já chegou.
    await expect(lastStamp(page)).toContainText('Cem escutas');
    await expect(page.getByRole('button', { name: 'Pausar a revisão' })).toBeVisible();
    await expect(anyDialog(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Pausar a revisão' }).click();
    await expect(anyDialog(page)).toHaveCount(0);
    await sideLink(page, 'Textos').click();
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
    await sideLink(page, 'Hoje').click();
    await expect(stampDialog(page, 'Cem escutas')).toBeVisible();
  });

  test('no celular o ícone tem o ponto enquanto o carimbo não foi mostrado', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|net::ERR|Failed to fetch/);
    await page.setViewportSize({ width: 390, height: 844 });
    // Só o pedido de "visto" falha: a janela não abre e o carimbo segue por ver.
    await page.route('**/_serverFn/**', (route) =>
      route.request().postData()?.includes('streak-7') ? route.abort('failed') : route.continue(),
    );
    await seedHistory(threeStampsHistory());
    const claim = page.waitForEvent('requestfailed', { timeout: 20_000 });
    await login(page);
    await claim;
    const icon = page.getByRole('main').getByRole('link', { name: /^Conquistas\s*, há carimbo novo$/ });
    await expect(icon).toBeVisible();
    await expect(anyDialog(page)).toHaveCount(0);

    await page.unroute('**/_serverFn/**');
    await page.reload();
    await expect(stampDialog(page, SEVEN)).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('main').getByRole('link', { name: 'Conquistas', exact: true })).toBeVisible();
  });

  // A partir de 1024 os cartões ficam ao lado, com "Outros em andamento"; abaixo, na fila, entre o destaque e o resto.
  test('os dois cartões ficam na coluna de "Outros" a partir de 1024 e na fila antes disso, sem rolagem lateral', async ({
    page,
  }) => {
    const history = threeStampsHistory();
    await seedHistory({
      ...history,
      // Estudado antes do outro: fica em "Outros em andamento".
      sessions: [...(history.sessions ?? []), { daysAgo: 5, minutes: 1, text: 'Carimbo Outro' }],
      texts: [
        { title: 'Carimbo Base', phase: 'practicing' },
        { title: 'Carimbo Outro', phase: 'practicing' },
      ],
    });
    await login(page);
    await stampDialog(page, SEVEN).getByRole('button', { name: 'Continuar' }).click({ timeout: 10_000 });
    await expect(anyDialog(page)).toHaveCount(0);
    const box = async (target: ReturnType<typeof lastStamp>) => {
      const found = await target.boundingBox();
      if (found === null) throw new Error('fora da tela');
      return found;
    };
    for (const width of [621, 768, 1024, 1280]) {
      const where = `em ${width}`;
      // biome-ignore lint/performance/noAwaitInLoops: a mesma tela, medida largura por largura
      await page.setViewportSize({ width, height: 800 });
      await animationsSettled(page);
      const focus = await box(page.locator('section').filter({ has: page.getByText('Continuar', { exact: true }) }));
      const others = await box(page.locator('section').filter({ has: page.getByText('Outros em andamento') }));
      const last = await box(lastStamp(page));
      const next = await box(nextStamp(page));
      if (width >= 1024) {
        expect(last.x, where).toBeGreaterThan(focus.x + focus.width);
        expect(Math.abs(others.x - last.x), where).toBeLessThanOrEqual(1);
      } else {
        expect(Math.abs(last.x - focus.x), where).toBeLessThanOrEqual(1);
        expect(last.y, where).toBeGreaterThanOrEqual(focus.y + focus.height);
      }
      expect(last.y, where).toBeGreaterThanOrEqual(others.y + others.height);
      expect(Math.abs(next.x - last.x), where).toBeLessThanOrEqual(1);
      expect(Math.abs(next.width - last.width), where).toBeLessThanOrEqual(1);
      expect(next.y, where).toBeGreaterThanOrEqual(last.y + last.height);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${where}: rolagem lateral`).toBeLessThanOrEqual(0);
    }
  });
});
