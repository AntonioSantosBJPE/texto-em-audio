import type { Page, Route } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test, waitForHydration } from './support/fixtures';
import { detailUrl, makeText } from './support/study';
import { expectSentence, next, readPosition, resumeNotice, search, unravelUrl } from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

async function advanceTo(page: Page, n: number, from = 1) {
  for (let at = from + 1; at <= n; at++) {
    // biome-ignore lint/performance/noAwaitInLoops: a navegação é em ordem
    await next(page).click();
    await expectSentence(page, at);
  }
}

const back = (page: Page) => page.getByRole('link', { name: 'Voltar ao texto' }).click();
const resume = (page: Page) => page.getByRole('link', { name: 'Continuar desvendando' }).click();

test('C-01: pelo Detalhe e pela Hoje, reabre na última frase vista, com o aviso', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'Retomada', { sentences: 4 });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Começar a desvendar' }).click();
  await expectSentence(page, 1);
  await expect(resumeNotice(page)).toHaveCount(0);
  await advanceTo(page, 3);

  await back(page);
  await resume(page);
  await expectSentence(page, 3);
  await expect(resumeNotice(page)).toContainText('Continuando da frase 3');
  await expect.poll(() => search(page)).toEqual({ frase: '3' });

  await page.goto('/');
  await page
    .locator('#conteudo')
    .getByRole('link', { name: /^Desvendar/ })
    .first()
    .click();
  await expectSentence(page, 3);
  await expect(resumeNotice(page)).toContainText('Continuando da frase 3');

  await next(page).click();
  await expectSentence(page, 4);
  await expect(resumeNotice(page)).toHaveCount(0);
});

test('C-02: outro navegador da mesma conta abre na mesma frase', async ({ page, browser }) => {
  await login(page);
  const { id } = await makeText(page, 'Dois navegadores', { sentences: 4 });
  await page.goto(unravelUrl(id));
  await advanceTo(page, 3);
  await expect.poll(() => readPosition('Dois navegadores')).toBe(3);

  const context = await browser.newContext();
  const other = await context.newPage();
  await login(other);
  await other.goto(unravelUrl(id));
  await waitForHydration(other);
  await expectSentence(other, 3);
  await expect(resumeNotice(other)).toContainText('Continuando da frase 3');
  await context.close();
});

test('C-03: com `frase` na URL ela vence, inclusive a primeira, e recarregar fica nela', async ({ page }) => {
  await login(page);
  const { id } = await makeText(page, 'URL vence', { sentences: 4 });
  await page.goto(unravelUrl(id));
  await advanceTo(page, 3);
  await expect.poll(() => readPosition('URL vence')).toBe(3);

  await page.goto(unravelUrl(id, 1));
  await expectSentence(page, 1);
  await expect(resumeNotice(page)).toHaveCount(0);
  await page.reload();
  await expectSentence(page, 1);
  expect(search(page)).toEqual({ frase: '1' });
  await expect.poll(() => readPosition('URL vence')).toBe(1);
});

test('C-04: depois do fim reabre na primeira, sem aviso; "Começar do início" no meio volta à primeira', async ({
  page,
}) => {
  await login(page);
  const { id } = await makeText(page, 'Fim e começo', { sentences: 3 });
  await page.goto(unravelUrl(id));
  await advanceTo(page, 3);
  await next(page).click();
  await expect(page.getByRole('heading', { name: 'Você chegou ao fim das 3 frases' })).toBeVisible();
  await expect.poll(() => readPosition('Fim e começo')).toBe('fim');

  await page.goto(unravelUrl(id));
  await expectSentence(page, 1);
  await expect(resumeNotice(page)).toHaveCount(0);

  await advanceTo(page, 2);
  await expect.poll(() => readPosition('Fim e começo')).toBe(2);
  await page.goto(unravelUrl(id));
  await expectSentence(page, 2);
  await page.getByRole('button', { name: 'Começar do início' }).click();
  await expectSentence(page, 1);
  await expect(resumeNotice(page)).toHaveCount(0);
  await expect.poll(() => readPosition('Fim e começo')).toBe(1);
});

test('C-06: sem rede a posição espera no aparelho, sobe depois, e reabrir antes disso já a usa', async ({
  page,
  context,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to fetch/);
  await login(page);
  const { id } = await makeText(page, 'Sem rede', { sentences: 4 });
  await page.goto(detailUrl(id));
  await page.getByRole('button', { name: 'Começar a desvendar' }).click();
  await expectSentence(page, 1);
  await expect.poll(() => readPosition('Sem rede')).toBe(1);
  const queued = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith('tea.position-queue.'))
        .flatMap((key) => JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[]),
    );

  await context.setOffline(true);
  await advanceTo(page, 2);
  await expect.poll(async () => (await queued()).length).toBe(1);
  expect(await readPosition('Sem rede')).toBe(1);
  await context.setOffline(false);
  await expect.poll(() => readPosition('Sem rede')).toBe(2);
  await expect.poll(queued).toEqual([]);

  // Só o envio da posição falha: a leitura do texto segue, e o banco fica para trás.
  const blockPosition = (route: Route) => {
    const body = route.request().postData() ?? '';
    return body.includes('seenAt') && body.includes('sentenceId') ? route.abort() : route.continue();
  };
  await page.route('**/_serverFn/**', blockPosition);
  await advanceTo(page, 4, 2);
  await back(page);
  await resume(page);
  await expectSentence(page, 4);
  await expect(resumeNotice(page)).toContainText('Continuando da frase 4');
  await page.goto(unravelUrl(id));
  await expectSentence(page, 4);
  expect(await readPosition('Sem rede')).toBe(2);

  await page.unroute('**/_serverFn/**', blockPosition);
  await page.reload();
  await expect.poll(() => readPosition('Sem rede')).toBe(4);
});
