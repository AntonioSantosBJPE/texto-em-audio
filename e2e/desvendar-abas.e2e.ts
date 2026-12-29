import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { openSecondTab } from './support/marking';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { addVariant, labelVariant, makeText, patchSentences, removeVariant, variantIds } from './support/study';
import {
  expectSentence,
  listen,
  next,
  previous,
  removeSentenceAt,
  search,
  unravelText,
  unravelUrl,
} from './support/unravel';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;

test.describe('C-22: duas abas de verdade, com o Desvendar aberto na outra', () => {
  test('a frase apagada em uma aba: a outra segue, e ao recarregar a URL aponta para a vizinha', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Frase apagada', { sentences: 4 });
    const other = await openSecondTab(page, unravelUrl(id, 4));
    await expectSentence(other, 4);

    await page.goto('/textos');
    await removeSentenceAt('Frase apagada', 3);

    // A aba antiga não quebra: continua na frase que já tinha, e navega.
    await expectSentence(other, 4);
    await previous(other).click();
    await expectSentence(other, 3);
    await next(other).click();
    await expectSentence(other, 4);
    await expect(other.getByText('Não foi possível carregar o texto')).toHaveCount(0);

    await other.reload();
    await expectSentence(other, 3);
    await expect.poll(() => search(other)).toEqual({ frase: '3' });
    await expect(other.getByRole('button', { name: 'Concluir' })).toBeVisible();
    await other.close();
  });

  test('a variante apagada em uma aba: a outra segue, e ao recarregar abre a primeira variante', async ({ page }) => {
    await login(page);
    const { id } = await makeText(page, 'Variante apagada', { sentences: 3 });
    await labelVariant('Variante apagada', 0, 'Longa');
    await addVariant('Variante apagada', 'Curta');
    const [, second] = await variantIds('Variante apagada');
    const other = await openSecondTab(page, unravelUrl(id, 2, second));
    await expectSentence(other, 2);
    await expect(other.getByText('Curta', { exact: false }).first()).toBeVisible();

    await removeVariant('Variante apagada', 1);

    await next(other).click();
    await expectSentence(other, 3);
    await expect(other.getByText('Não foi possível carregar o texto')).toHaveCount(0);

    await other.goto(unravelUrl(id, 2, second));
    await expectSentence(other, 1);
    await expect.poll(() => search(other)).toEqual({ frase: '1' });
    await expect(other.getByText(/Longa/).first()).toBeVisible();
    await other.close();
  });

  test('o texto apagado em uma aba: a outra segue, e ao recarregar mostra "Texto não encontrado"', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const id = await unravelText(page, 'Texto apagado');
    const other = await openSecondTab(page, unravelUrl(id, 2));
    await expectSentence(other, 2);

    await page.goto('/textos');
    await page.getByRole('button', { name: 'Ações do texto Texto apagado' }).click();
    await page.getByRole('menuitem', { name: 'Apagar' }).click();
    await page.getByRole('button', { name: 'Apagar texto' }).click();
    // Com o diálogo aberto o fundo sai da árvore de acessibilidade: o link já "some" para o getByRole com o delete ainda no ar.
    // O diálogo só fecha depois da resposta do servidor.
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await expect(page.getByRole('link', { name: 'Texto apagado' })).toHaveCount(0);

    // A aba antiga ainda mostra o que carregou: troca de frase e, ao ouvir, avisa sem quebrar.
    await next(other).click();
    await expectSentence(other, 3);
    await listen(other).click();
    await expect(other.getByRole('alert')).toBeVisible();
    await expectSentence(other, 3);

    await other.reload();
    await expect(other.getByRole('heading', { name: 'Texto não encontrado', level: 1 })).toBeVisible();
    await expect(other.getByText('Frase 3.')).toHaveCount(0);
    await other.close();
  });
});

test.describe('C-23: dois usuários de verdade, no Desvendar', () => {
  test('o link do Desvendar de uma conta, aberto por outra, dá "não encontrado" e nenhum dado dele', async ({
    page,
    browser,
    baseURL,
  }) => {
    await removeSecondUser();
    createSecondUser();
    try {
      await login(page);
      const { id } = await makeText(page, 'Segredo do Desvendar', { audio: true, sentences: 3 });
      await patchSentences('Segredo do Desvendar', 0, [{ note: 'Nota privada da primeira frase.' }]);
      // O dono vê tudo: sem isso, o "não encontrado" abaixo poderia ser só um texto que nunca existiu. Entrar pela
      // navegação do app mostra o pedido que a tela faz ao servidor.
      await page.goto(`/textos/${id}`);
      const read = page.waitForRequest(
        (request) => request.url().includes('/_serverFn/') && request.url().includes(id),
      );
      await page.getByRole('button', { name: 'Começar a desvendar' }).click();
      const readRequest = await read;
      const { cookie: _cookie, ...readHeaders } = readRequest.headers();
      await expect(page.getByText('Nota privada da primeira frase.')).toBeVisible();

      const context = await browser.newContext({
        baseURL: baseURL ?? '',
        locale: 'pt-BR',
        extraHTTPHeaders: { 'x-forwarded-for': '10.250.250.8' },
      });
      try {
        const other = await context.newPage();
        await other.goto('/login');
        await other.getByLabel('E-mail').fill(SECOND_USER.email);
        await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
        await other.getByRole('button', { name: 'Entrar' }).click();
        await other.waitForURL((url) => !url.pathname.startsWith('/login'));

        const secrets = ['Segredo do Desvendar', 'Nota privada', 'Tradução 1.', 'Frase 1.'];
        for (const path of [`/textos/${id}/desvendar`, `/textos/${id}/desvendar?frase=2`, `/textos/${id}`]) {
          // biome-ignore lint/performance/noAwaitInLoops: uma rota de cada vez
          const html = await (await other.request.get(path)).text();
          for (const secret of secrets) {
            // Booleano: uma falha não despeja a página inteira no relatório.
            expect(html.includes(secret), `HTML de ${path} com "${secret}"`).toBe(false);
          }
          await other.goto(path);
          await expect(other.getByRole('heading', { name: 'Texto não encontrado', level: 1 })).toBeVisible();
          await expect(other.getByRole('link', { name: 'Voltar para Textos' })).toBeVisible();
          await Promise.all(secrets.map((secret) => expect(other.getByText(secret)).toHaveCount(0)));
        }

        // O pedido que a tela do dono fez, repetido com a sessão da outra conta.
        const body = await (await other.request.get(readRequest.url(), { headers: readHeaders })).text();
        expect(body.includes('not-found'), 'resposta sem "not-found"').toBe(true);
        for (const secret of secrets) {
          expect(body.includes(secret), `resposta da server function com "${secret}"`).toBe(false);
        }
      } finally {
        await context.close();
      }
    } finally {
      await removeSecondUser();
    }
  });
});
