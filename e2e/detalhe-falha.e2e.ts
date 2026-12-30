import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { resetSettings, resetTexts } from './support/db';
import { expect, test, waitForControl } from './support/fixtures';
import { goOfflineOnTextRead } from './support/offline';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { isSamePage, markPage, openFromMenu } from './support/session';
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

    // A rede cai quando a tela pede o texto, depois da sessão (beforeLoad): a consulta nasce com o navegador offline.
    await goOfflineOnTextRead(page, context, id);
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

// 1.11c, C-03 e C-04: o Markdown chega depois da tela. Sem ele a nota fica em texto simples; nunca há recarga.
const MARKDOWN_CHUNK = '**/assets/markdown-body-*';
const NOTE = 'Nota com **destaque** e um [link](https://exemplo.com).';
const bold = (page: Page) => page.getByRole('main').locator('strong', { hasText: 'destaque' });

test.describe('1.11c: o código das notas', () => {
  test('não chega: a nota aparece em texto simples, sem recarregar, e a visita seguinte o busca de novo', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|dynamically imported module/);
    await login(page);
    await makeText(page, 'Texto com nota');
    await patchText('Texto com nota', { notes: NOTE });
    await openFromList(page, 'Texto com nota');
    await page.route(MARKDOWN_CHUNK, (route) => route.abort('failed'));
    await markPage(page);

    await page.getByRole('link', { name: 'Texto com nota' }).click();
    await expect(page.getByRole('heading', { name: 'Texto com nota', level: 1 })).toBeVisible();
    await expect(page.getByText(NOTE)).toBeVisible();
    await expect(bold(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await isSamePage(page)).toBe(true);

    await page.unroute(MARKDOWN_CHUNK);
    await openFromMenu(page, 'Textos');
    await page.getByRole('link', { name: 'Texto com nota' }).click();
    await expect(bold(page)).toHaveCount(1);
    expect(await isSamePage(page)).toBe(true);
  });

  test('texto sem nota não baixa o código das notas', async ({ page }) => {
    await login(page);
    await makeText(page, 'Texto sem nota');
    let asked = 0;
    await page.route(MARKDOWN_CHUNK, (route) => {
      asked += 1;
      return route.continue();
    });
    await openFromList(page, 'Texto sem nota');
    await page.getByRole('link', { name: 'Texto sem nota' }).click();
    await expect(page.getByRole('heading', { name: 'Texto sem nota', level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(asked).toBe(0);
  });

  // Nota grande de propósito: acima de 12,8 KB o React pode mandar a fronteira em pedaço separado.
  for (const [size, filler] of [
    ['curta', ''],
    ['de 20 mil caracteres', `\n\n${'Mais uma linha da nota. '.repeat(800)}`],
  ] as const) {
    test(`carga direta com o código atrasado, nota ${size}: o HTML do servidor fica, mesmo com clique antes`, async ({
      page,
    }) => {
      await login(page);
      const { id } = await makeText(page, 'Texto com nota atrasada');
      await patchText('Texto com nota atrasada', { notes: `${NOTE}${filler}` });
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let held = 0;
      await page.route(MARKDOWN_CHUNK, async (route) => {
        held += 1;
        await gate;
        await route.continue();
      });

      // `mainFrame`: o `goto` da página espera a tela inteira, e aqui um pedaço fica sem código de propósito.
      await page.mainFrame().goto(`/textos/${id}`);
      await waitForControl(page.getByRole('button', { name: 'Notas do texto' }));
      await expect.poll(() => held).toBeGreaterThan(0);
      await expect(bold(page)).toHaveCount(1);
      // Atualização de estado acima da fronteira ainda por hidratar.
      await page.getByRole('button', { name: 'Notas do texto' }).click();
      await expect(bold(page)).toHaveCount(1);
      release();
      await expect(page.getByRole('button', { name: 'Notas do texto' })).toHaveAttribute('aria-expanded', 'true');
      await expect(bold(page)).toHaveCount(1);
    });
  }

  test('carga direta sem o código: fica o HTML do servidor, sem recarregar', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|dynamically imported module/);
    await login(page);
    const { id } = await makeText(page, 'Texto sem o código');
    await patchText('Texto sem o código', { notes: NOTE });
    let asked = 0;
    await page.route(MARKDOWN_CHUNK, (route) => {
      asked += 1;
      return route.abort('failed');
    });
    // `mainFrame`: o `goto` da página espera a tela inteira, e aqui um pedaço fica sem código de propósito.
    await page.mainFrame().goto(`/textos/${id}`);
    await waitForControl(page.getByRole('button', { name: 'Notas do texto' }));
    await markPage(page);
    await expect.poll(() => asked).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Notas do texto' }).click();
    await expect(page.getByRole('button', { name: 'Notas do texto' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('main')).toContainText('destaque');
    await page.waitForLoadState('networkidle');
    expect(await isSamePage(page)).toBe(true);
    expect(asked).toBeLessThan(3);
  });
});
