import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { makeText, patchText } from './support/study';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const FAILED = /Failed to load resource|ERR_FAILED|Failed to fetch/;

// A lista já está na tela; abrir o cartão é a navegação em que o texto falha ou demora. A primeira chamada de cada
// navegação é a da sessão (beforeLoad); a seguinte é a do texto.
async function openFromList(page: Page, title: string) {
  await page.goto('/textos');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
}

test.describe('C-20: o texto falhando e demorando', () => {
  test('falhando: aviso com "Tentar de novo" que funciona, nunca tela vazia', async ({ page, consoleGuard }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Texto que falha');
    await openFromList(page, 'Texto que falha');

    let calls = 0;
    await page.route('**/_serverFn/**', (route) => {
      calls += 1;
      return calls === 1 ? route.continue() : route.abort('failed');
    });
    await page.getByRole('link', { name: 'Texto que falha' }).click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('main').getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
    // Não é a tela do roteador, nem uma página em branco.
    await expect(page.getByText('Something went wrong!')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Texto que falha', level: 1 })).toHaveCount(0);

    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('heading', { name: 'Texto que falha', level: 1 })).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  });

  // Rede realmente fora (`navigator.onLine` falso): sem `networkMode: 'always'` o Query pausa a leitura e a tela fica
  // no esqueleto, sem aviso nem botão. Rota abortada não prova isso.
  test('sem rede de verdade ao abrir: aviso com "Tentar de novo" em vez do esqueleto eterno', async ({
    page,
    context,
    consoleGuard,
  }) => {
    consoleGuard.allow(FAILED);
    await login(page);
    const { id } = await makeText(page, 'Texto sem rede');
    // Abre o texto uma vez antes: os arquivos da tela vêm do cache; sem eles, offline, o navegador recarrega a página.
    await page.goto(`/textos/${id}`);
    await expect(page.getByRole('heading', { name: 'Texto sem rede', level: 1 })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Menu lateral' })
      .getByRole('link', { name: 'Textos', exact: true })
      .click();
    await expect(page.getByRole('link', { name: 'Texto sem rede' })).toBeVisible();

    // A primeira chamada é a da sessão (beforeLoad): a resposta chega e só então a rede cai, antes de o loader do texto
    // pedir os dados. Assim o navegador já está offline quando a consulta nasce (é aí que o Query a pausava).
    let calls = 0;
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      if (calls > 1) return route.continue().catch(() => undefined);
      const response = await route.fetch();
      await context.setOffline(true);
      return route.fulfill({ response });
    });
    await page.getByRole('link', { name: 'Texto sem rede' }).click();
    await expect(page.getByText('Não foi possível carregar o texto')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Confira a conexão e tente de novo.');
    await expect(page.getByRole('status', { name: 'Carregando o texto' })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button', { name: 'Tentar de novo' })).toBeVisible();

    await context.setOffline(false);
    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('heading', { name: 'Texto sem rede', level: 1 })).toBeVisible();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/textos/${id}$`));
  });

  test('demorando: a tela de carregando ocupa o lugar do texto e, ao chegar, o texto aparece', async ({ page }) => {
    await login(page);
    await makeText(page, 'Texto que demora');
    await openFromList(page, 'Texto que demora');

    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    await page.route('**/_serverFn/**', async (route) => {
      calls += 1;
      if (calls > 1) await gate;
      await route.continue().catch(() => undefined);
    });
    await page.getByRole('link', { name: 'Texto que demora' }).click();
    const loading = page.getByRole('status', { name: 'Carregando o texto' });
    await expect(loading).toBeVisible();
    await expect(page.getByRole('main')).not.toBeEmpty();
    await expect(page.getByText('Não foi possível carregar o texto')).toHaveCount(0);
    await expect(page.getByText('Texto não encontrado')).toHaveCount(0);

    release();
    await expect(page.getByRole('heading', { name: 'Texto que demora', level: 1 })).toBeVisible();
    await expect(loading).toHaveCount(0);
  });
});

test.describe('C-23: dois usuários de verdade', () => {
  test('o link do texto de uma conta, aberto por outra, dá "não encontrado" e nenhum dado dele', async ({
    page,
    browser,
    baseURL,
  }) => {
    await removeSecondUser();
    createSecondUser();
    try {
      await login(page);
      const { id } = await makeText(page, 'Segredo da primeira conta', { audio: true, tag: 'reservada' });
      await patchText('Segredo da primeira conta', {
        notes: 'Nota privada da primeira conta.',
        sourceUrl: 'https://exemplo.com/privado',
      });
      // O dono vê tudo: sem isso, o "não encontrado" abaixo poderia ser só um texto que nunca existiu. A navegação dentro
      // do app mostra o pedido que a tela faz ao servidor.
      await page.goto('/textos');
      const read = page.waitForRequest(
        (request) => request.url().includes('/_serverFn/') && request.url().includes(id),
      );
      await page.getByRole('link', { name: 'Segredo da primeira conta' }).click();
      const readRequest = await read;
      const { cookie: _cookie, ...readHeaders } = readRequest.headers();
      await expect(page.getByText('Tradução 1.')).toBeVisible();

      // Outra conta, num navegador à parte (cookie próprio, IP próprio para o limite do login).
      const context = await browser.newContext({
        baseURL: baseURL ?? '',
        locale: 'pt-BR',
        extraHTTPHeaders: { 'x-forwarded-for': '10.250.250.7' },
      });
      try {
        const other = await context.newPage();
        await other.goto('/login');
        await other.getByLabel('E-mail').fill(SECOND_USER.email);
        await other.getByLabel('Senha', { exact: true }).fill(SECOND_USER.password);
        await other.getByRole('button', { name: 'Entrar' }).click();
        await other.waitForURL((url) => !url.pathname.startsWith('/login'));

        // Link direto (HTML do servidor) e o mesmo pedido da tela: nenhum dos dois traz dado do texto.
        const direct = await other.request.get(`/textos/${id}`);
        const html = await direct.text();
        for (const secret of [
          'Segredo da primeira conta',
          'Nota privada',
          'reservada',
          'Tradução 1.',
          'exemplo.com/privado',
        ]) {
          // Booleano: uma falha não despeja a página inteira no relatório.
          expect(html.includes(secret), `HTML do servidor com "${secret}"`).toBe(false);
        }
        await other.goto(`/textos/${id}`);
        await expect(other.getByRole('heading', { name: 'Texto não encontrado', level: 1 })).toBeVisible();
        await expect(other.getByRole('link', { name: 'Voltar para Textos' })).toBeVisible();
        await expect(other.getByText('Segredo da primeira conta')).toHaveCount(0);
        await expect(other.getByText('Tradução 1.')).toHaveCount(0);
        await expect(other.getByText('Nota privada')).toHaveCount(0);
        await expect(other.getByText('reservada')).toHaveCount(0);

        // O pedido que a tela faz ao navegar (a server function do texto), repetido com a sessão da outra conta.
        const body = await (await other.request.get(readRequest.url(), { headers: readHeaders })).text();
        expect(body.includes('not-found'), 'resposta sem "not-found"').toBe(true);
        for (const secret of ['Segredo da primeira conta', 'Nota privada', 'reservada', 'Tradução 1.']) {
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
