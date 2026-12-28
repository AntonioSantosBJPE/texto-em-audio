import type { Locator, Page } from '@playwright/test';
import { longMp3 } from './support/audio-files';
import { login } from './support/auth';
import { addStudySessionToday, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { MINI, makePlayables } from './support/playlist';
import { smallTouchTargets } from './support/study';
import { makeTodayTexts } from './support/today';

test.setTimeout(30_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const ALLOW = /Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//;
const nav = (page: Page) => page.getByRole('navigation', { name: 'Barra inferior' });
const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('elemento sem caixa na tela');
  return found;
};

async function open(page: Page) {
  await login(page);
  await makePlayables(
    page,
    [
      { title: 'Cel Feito A', phase: 'done' },
      { title: 'Cel Feito B', phase: 'done' },
    ],
    longMp3('hoje-celular.mp3', 6),
  );
  await makeTodayTexts(page, [
    { title: 'Cel Beta', phase: 'unraveling', listens: 2, minutesAgo: 30 },
    { title: 'Cel Alfa', phase: 'practicing', listens: 3, minutesAgo: 5 },
  ]);
  await addStudySessionToday('Cel Feito A', 14 * 60 + 55, 'practice');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cel Alfa', level: 3 })).toBeVisible();
}

test.describe('C-09 e C-05: a Hoje no celular (390 px)', () => {
  test('uma coluna na ordem meta, destaque, outros e revisão; sem rolagem lateral; alvos de toque de 44 px', async ({
    page,
  }) => {
    await open(page);
    const goal = await box(page.getByRole('progressbar', { name: 'Meta do dia' }));
    const focus = await box(page.getByRole('heading', { name: 'Cel Alfa', level: 3 }));
    const other = await box(page.getByRole('heading', { name: 'Cel Beta', level: 3 }));
    const review = await box(page.getByRole('heading', { name: 'Concluídos', level: 3 }));
    expect(goal.y).toBeLessThan(focus.y);
    expect(focus.y).toBeLessThan(other.y);
    expect(other.y).toBeLessThan(review.y);
    // Uma coluna: os blocos começam na mesma margem esquerda.
    expect(Math.abs(focus.x - goal.x)).toBeLessThanOrEqual(24);
    expect(Math.abs(other.x - review.x)).toBeLessThanOrEqual(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    // Os círculos e o play têm 34 px visíveis e a área de toque de 44 px vem do pseudo-elemento (como os chips da lista); o link
    // "Concluídos" estica o toque pelo cartão inteiro.
    const small = await smallTouchTargets(page);
    const circles = small.filter((name) =>
      /^(Desvendar|Praticar|Dominar) Cel |^Tocar a revisão|^Concluídos:/.test(name),
    );
    expect(small.filter((name) => !circles.includes(name))).toEqual([]);
    const reach = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main a[href] > svg, main button')]
        .map((node) => node.closest<HTMLElement>('a, button'))
        .filter((node): node is HTMLElement => {
          // Sem caixa não é alvo (o que o celular esconde).
          const width = node?.getBoundingClientRect().width ?? 0;
          return width > 0 && width < 43.5;
        })
        .map((node) => Number.parseFloat(getComputedStyle(node, '::after').width)),
    );
    expect(reach.length).toBeGreaterThan(0);
    for (const width of reach) expect(width).toBeGreaterThanOrEqual(44);
  });

  test('tocando a revisão: o mini-player fica acima da barra inferior e o cartão continua à vista', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('button', { name: 'Tocar a revisão' }).click();
    await expect(page.getByRole('button', { name: 'Pausar a revisão' })).toBeVisible();
    await expect(MINI(page)).toBeVisible();
    const mini = await box(MINI(page));
    const bar = await box(nav(page));
    expect(mini.y + mini.height, 'acima da barra').toBeLessThanOrEqual(bar.y + 0.5);
    const toggle = await box(page.getByRole('button', { name: 'Pausar a revisão' }));
    expect(toggle.y + toggle.height, 'o play não fica atrás do mini-player').toBeLessThanOrEqual(mini.y + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('falha ao atualizar: a faixa fica acima da meta, com o conteúdo, e o "Tentar de novo" tem 44 px', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(ALLOW);
    await open(page);
    await page.route('**/_serverFn/**', (route) => route.abort('failed'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    const notice = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar' });
    await expect(notice).toBeVisible();
    const strip = await box(notice);
    const goal = await box(page.getByRole('progressbar', { name: 'Meta do dia' }));
    expect(strip.y + strip.height).toBeLessThanOrEqual(goal.y);
    expect((await box(notice.getByRole('button', { name: 'Tentar de novo' }))).height).toBeGreaterThanOrEqual(43.5);
    await expect(page.getByRole('heading', { name: 'Cel Alfa', level: 3 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
