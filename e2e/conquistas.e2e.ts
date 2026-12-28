import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { animationsSettled, axeViolations } from './support/axe';
import { markAllStampsSeen } from './support/db';
import { expect, test } from './support/fixtures';
import { resetHistory, seedHistory } from './support/progress';
import { lastStamp, sideLink, threeStampsHistory } from './support/stamps';

test.setTimeout(60_000);
test.beforeEach(resetHistory);
test.afterEach(resetHistory);

const title = (page: Page) => page.getByRole('heading', { name: 'Conquistas', level: 1 });
const stamp = (page: Page, key: string) => page.locator(`[data-stamp="${key}"]`);
const panel = (page: Page) => page.getByRole('complementary', { name: 'Detalhe do carimbo' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Cem escutas' });
const chosen = (page: Page) => new URL(page.url()).searchParams.get('carimbo');
// Os mesmos três marcos, já vistos quando o teste não é sobre a janela.
const seen = threeStampsHistory('seen');

// Os três ganhos pela conferência do app e já vistos: a Conquistas confere sem abrir janela.
async function openAchievements(page: Page) {
  await seedHistory(threeStampsHistory());
  await login(page, '/login?redirect=%2Fconquistas');
  await expect(title(page)).toBeVisible();
  await expect(page.getByText('de 16 carimbos')).toBeVisible();
}

test.describe('3.2 C-08: Conquistas', () => {
  test('grade com alguns: a contagem, o ganho com data e o que falta com o progresso', async ({ page }) => {
    await openAchievements(page);
    await expect(page.getByText('3de 16 carimbos')).toBeVisible();
    await expect(page.locator('[data-stamp]')).toHaveCount(16);
    await expect(stamp(page, 'listens-100')).toContainText('Cem escutas');
    await expect(stamp(page, 'streak-30')).toContainText('7/30');
  });

  test('sem nenhum e com todos', async ({ page }) => {
    await login(page);
    await page.goto('/conquistas');
    await expect(page.getByText('0de 16 carimbos')).toBeVisible();
    await markAllStampsSeen();
    await page.reload();
    await expect(page.getByText('16de 16 carimbos')).toBeVisible();
  });

  test('painel: a escolha vai à URL, fica no recarregar e o voltar a tira; pelo teclado', async ({ page }) => {
    await openAchievements(page);
    await stamp(page, 'listens-100').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => chosen(page)).toBe('listens-100');
    await expect(panel(page)).toContainText('Cem escutas');
    await expect(stamp(page, 'listens-100')).toHaveAttribute('aria-pressed', 'true');
    await stamp(page, 'streak-30').click();
    await expect.poll(() => chosen(page)).toBe('streak-30');
    await page.reload();
    await expect(panel(page)).toContainText('Trinta dias');
    await expect(stamp(page, 'streak-30')).toHaveAttribute('aria-pressed', 'true');
  });

  test('voltar do navegador fecha o carimbo aberto e fica na Conquistas', async ({ page }) => {
    await openAchievements(page);
    await stamp(page, 'listens-100').click();
    await expect.poll(() => chosen(page)).toBe('listens-100');
    await page.goBack();
    await expect.poll(() => chosen(page)).toBeNull();
    await expect(title(page)).toBeVisible();
  });

  test('da Hoje: "Ver conquistas" e o voltar para a Hoje', async ({ page }) => {
    await seedHistory(seen);
    await login(page);
    // Com os 16 marcados como vistos, só o último.
    await lastStamp(page).getByRole('link', { name: 'Ver conquistas' }).click();
    await expect(title(page)).toBeVisible();
    await stamp(page, 'listens-100').click();
    await page.getByRole('main').getByRole('link', { name: 'Hoje' }).click();
    await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('do Progresso: o voltar devolve o Progresso como estava', async ({ page }) => {
    await seedHistory(seen);
    await login(page);
    await sideLink(page, 'Progresso').click();
    await page.getByRole('button', { name: '7d', exact: true }).click();
    await expect(page).toHaveURL(/periodo=7d/);
    await page.getByRole('main').getByRole('link', { name: 'Conquistas' }).click();
    await expect(title(page)).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Progresso' }).click();
    await expect(page).toHaveURL(/\/progresso\?periodo=7d$/);
  });

  test('recarregar tendo vindo do Progresso: console limpo e o voltar continua sendo Progresso', async ({ page }) => {
    await seedHistory(seen);
    await login(page, '/login?redirect=%2Fprogresso');
    await page.getByRole('main').getByRole('link', { name: 'Conquistas' }).click();
    await expect(title(page)).toBeVisible();
    // O `consoleGuard` reprova o erro de hidratação.
    await page.reload();
    await expect(page.getByText('de 16 carimbos')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.getByRole('main').getByRole('link', { name: 'Progresso' }).click();
    await expect(page.getByRole('heading', { name: 'Progresso', level: 1 })).toBeVisible();
  });

  test('celular: a gaveta abre, fica no recarregar, fecha devolvendo o foco e o voltar a fecha', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAchievements(page);
    await stamp(page, 'listens-100').click();
    await expect(sheet(page)).toBeVisible();
    await expect.poll(() => chosen(page)).toBe('listens-100');
    await sheet(page).getByRole('button', { name: 'Fechar' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(stamp(page, 'listens-100')).toBeFocused();
    await expect.poll(() => chosen(page)).toBeNull();

    await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);

    await stamp(page, 'listens-100').click();
    await expect(sheet(page)).toBeVisible();
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(title(page)).toBeVisible();

    await stamp(page, 'listens-100').click();
    await expect(sheet(page)).toBeVisible();
    await page.reload();
    await expect(sheet(page)).toBeVisible();
  });
});

test.describe('3.2 C-09: axe e larguras', () => {
  test('axe e sem rolagem lateral a 320, 390 e 1280, claro e escuro, com painel e gaveta', async ({ page }) => {
    await openAchievements(page);
    for (const theme of ['light', 'dark'] as const) {
      for (const width of [320, 390, 1280]) {
        const where = `${theme}, ${width}`;
        // biome-ignore lint/performance/noAwaitInLoops: o mesmo estado da tela, medido combinação por combinação
        await page.setViewportSize({ width, height: width === 1280 ? 800 : 844 });
        await page.goto('/conquistas?carimbo=listens-100');
        await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
        const open = width === 1280 ? panel(page) : sheet(page);
        await expect(open).toContainText('Cem escutas');
        await animationsSettled(page);
        expect(await axeViolations(page, { popupOpen: width !== 1280 }), where).toEqual([]);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${where}: rolagem lateral`).toBeLessThanOrEqual(0);
        if (width !== 1280) {
          await page.keyboard.press('Escape');
          await expect(open).toHaveCount(0);
          expect(await axeViolations(page), `${where}: grade`).toEqual([]);
        }
      }
    }
  });
});
