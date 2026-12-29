import type { Page } from '@playwright/test';
import { deferred } from '../src/shared/lib/test/deferred';
import { login } from './support/auth';
import { keepCards, makeCardsDue, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { addAllCards, checkAxeAndScroll, detailUrl, makeText } from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const kpi = (page: Page, label: string) => page.getByRole('listitem').filter({ hasText: label });
const days = (page: Page) => page.getByRole('region', { name: 'Próximos 7 dias' }).getByRole('listitem');

async function dueCards(page: Page) {
  const { id } = await makeText(page, 'Números', { sentences: 3 });
  await page.goto(detailUrl(id));
  await addAllCards(page, 3);
  await keepCards('reading');
  await makeCardsDue();
}

async function answer(page: Page, n: number, total: number, key: '1' | '4') {
  await expect(page.getByRole('heading', { name: new RegExp(`card ${n} de ${total}$`) })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: /Fácil$/ })).toBeVisible();
  await page.keyboard.press(key);
}

for (const width of [390, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`os números mudam depois da sessão, ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      await login(page);
      await dueCards(page);
      await page.goto('/cards');
      await expect(kpi(page, 'acerto 30d')).toContainText('—');
      await expect(kpi(page, 'maduros')).toContainText('0');
      await expect(days(page).first()).toContainText('hoje: 3 cards');
      await checkAxeAndScroll(page, 'números antes da sessão');

      // Um toque no texto põe a revisão no escopo dele, por teclado.
      await page
        .getByRole('region', { name: 'Para hoje, por texto' })
        .getByRole('button', { name: /Números/ })
        .focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('region', { name: 'Revisão de hoje' })).toBeFocused();
      await page.getByRole('link', { name: 'Revisar 3 cards' }).press('Enter');
      await answer(page, 1, 3, '1');
      await answer(page, 2, 4, '4');
      await answer(page, 3, 4, '4');
      await answer(page, 4, 4, '4');
      await expect(page.getByRole('heading', { name: '3 cards revisados' })).toBeFocused();

      await page.goto('/cards');
      await expect(kpi(page, 'acerto 30d')).toContainText('67%');
      await expect(days(page).first()).toContainText('hoje: 0 cards');
      await expect(page.getByRole('region', { name: 'Para hoje, por texto' })).toHaveCount(0);
      await checkAxeAndScroll(page, 'números depois da sessão');
    });
  }
}

test('Escuta e Leitura vencidas da mesma frase: a barra "hoje" é o "Revisar"', async ({ page }) => {
  await login(page);
  // Com áudio e marcação as duas ficam prontas: são 6 cards vencidos, um por frase entra no dia.
  const { id } = await makeText(page, 'Números', {
    sentences: 3,
    audio: true,
    timings: [
      [0, 300],
      [300, 600],
      [600, 900],
    ],
  });
  await page.goto(detailUrl(id));
  await addAllCards(page, 3);
  await makeCardsDue();
  await page.goto('/cards');
  await expect(page.getByRole('link', { name: 'Revisar 3 cards' })).toBeVisible();
  await expect(days(page).first()).toContainText('hoje: 3 cards');
});

test('números que não carregam não param a revisão, e tentar de novo os traz', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//);
  await login(page);
  await dueCards(page);
  // O nome da função não vai na URL do build: derruba a resposta que traz os números.
  await page.route('**/_serverFn/**', async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes('nextDays')) return route.abort('failed');
    return route.fulfill({ response });
  });
  await page.goto('/cards');
  await expect(page.getByText('Não foi possível carregar os números.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revisar 3 cards' })).toBeVisible();
  await checkAxeAndScroll(page, 'números com falha');
  await page.unroute('**/_serverFn/**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(kpi(page, 'maduros')).toBeVisible();
});

test('com a rede fora os números avisam, o resto da tela segue, e tentar de novo os traz', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|net::ERR|Failed to fetch|\/_serverFn\//);
  await login(page);
  await dueCards(page);
  // Segura a leitura dos números até a rede cair: com eles já na tela, a falha de uma releitura mantém os de antes.
  const held = deferred<void>();
  const asked = deferred<void>();
  await page.route('**/_serverFn/**', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes('nextDays')) return route.fulfill({ response });
    asked.resolve();
    await held.promise;
    return route.abort('internetdisconnected');
  });
  await page.goto('/cards');
  await asked.promise;
  await context.setOffline(true);
  held.resolve();
  const notice = page.getByText('Não foi possível carregar os números.');
  await expect(notice).toBeVisible();
  // Sem a interceptação, quem derruba a nova tentativa é a rede fora de verdade.
  await page.unroute('**/_serverFn/**');
  const failed = page.waitForEvent('requestfailed');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await failed;
  await expect(notice).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revisar 3 cards' })).toBeVisible();
  const free = page.getByRole('region', { name: 'Estudo livre' });
  await free.getByRole('checkbox', { name: /Números/ }).check();
  await expect(free.getByRole('link', { name: 'Estudar 3 cards' })).toBeVisible();
  await checkAxeAndScroll(page, 'números sem rede');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(kpi(page, 'maduros')).toBeVisible();
  await expect(notice).toHaveCount(0);
});
