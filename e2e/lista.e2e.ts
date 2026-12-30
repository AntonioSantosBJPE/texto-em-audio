import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { countTexts, resetSettings, resetTexts } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(async () => {
  await resetTexts();
  await resetSettings();
});
test.afterEach(async () => {
  await resetTexts();
  await resetSettings();
});

const EDIT_URL = /\/textos\/([0-9a-f-]{36})\/editar$/;

// Cadastra um texto pela tela: título, uma tag e frases já divididas.
async function createText(page: Page, title: string, body: string, tag?: string) {
  await page.goto('/textos/novo');
  await page.getByRole('textbox', { name: 'Título' }).fill(title);
  if (tag !== undefined) {
    await page.getByRole('textbox', { name: 'Tags' }).fill(tag);
    await page.getByRole('button', { name: 'Adicionar' }).click();
  }
  await page.getByRole('textbox', { name: 'Texto completo' }).fill(body);
  await page.getByRole('button', { name: 'Dividir em frases' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('status')).toHaveText('Salvo');
}

test('primeiro uso: convite para cadastrar o primeiro texto', async ({ page }) => {
  await login(page, '/login');
  await page.goto('/textos');
  await expect(page.getByText('Cadastre seu primeiro texto')).toBeVisible();
  await page.getByRole('link', { name: 'Novo texto' }).click();
  await expect(page).toHaveURL(/\/textos\/novo$/);
});

test('lista: mais recente primeiro, cartão leva ao Detalhe, "Editar" à edição, e o estado novo aparece depois de salvar', async ({
  page,
}) => {
  await login(page);
  await createText(page, 'Primeiro texto', 'One. Two. Three.', 'casa');
  await createText(page, 'Segundo texto', 'Only one sentence.');

  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page.locator('p', { hasText: /^2 textos$/ })).toBeVisible();
  const cards = page.getByRole('listitem');
  await expect(cards.nth(0)).toContainText('002');
  await expect(cards.nth(0)).toContainText('Segundo texto');
  await expect(cards.nth(0)).toContainText('1 frase');
  await expect(cards.nth(1)).toContainText('001');
  await expect(cards.nth(1)).toContainText('3 frases');
  await expect(cards.nth(1)).toContainText('casa');

  // O cartão inteiro abre o Detalhe (clique fora do título); "Editar" leva à edição e, depois de salvar, a lista traz o novo.
  await cards.nth(1).click({ position: { x: 250, y: 50 } });
  await expect(page).toHaveURL(/\/textos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Primeiro texto', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Editar', exact: true }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Primeiro texto');
  await page.getByRole('textbox', { name: 'Título' }).fill('Primeiro, renomeado');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status')).toHaveText('Salvo');
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'Primeiro, renomeado' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Primeiro texto', exact: true })).toHaveCount(0);
});

test('SSR: a lista vem no HTML e a hidratação não busca de novo', async ({ page }) => {
  await login(page);
  await createText(page, 'Texto no HTML', 'Hello there.');
  const html = await (await page.request.get('/textos')).text();
  expect(html).toContain('Texto no HTML');

  const fetches: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/')) fetches.push(request.url());
  });
  await page.goto('/textos');
  await expect(page.getByRole('link', { name: 'Texto no HTML' })).toBeVisible();
  // A única chamada é a do vocabulário, que vem à parte (spec 4.8, D8): o número no cartão é a prova de que foi ela.
  await expect(page.getByRole('listitem')).toContainText('0% conhecidas · 2 novas');
  expect(fetches).toHaveLength(1);
});

test('erro ao carregar: "Tentar de novo" busca outra vez e mostra a lista', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
  await login(page);
  await createText(page, 'Texto que volta', 'Hello there.');
  await page.getByRole('link', { name: 'Ajustes', exact: true }).first().click();
  // A URL muda antes de o loader de Ajustes acabar; a chamada dele não pode entrar na contagem abaixo.
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();

  // A primeira chamada de cada navegação é a da sessão (beforeLoad); a seguinte, a lista, é a que falha.
  let calls = 0;
  await page.route('**/_serverFn/**', (route) => {
    calls += 1;
    return calls === 1 ? route.continue() : route.abort('failed');
  });
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page.getByText('Não foi possível carregar os textos')).toBeVisible();
  await page.unroute('**/_serverFn/**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('link', { name: 'Texto que volta' })).toBeVisible();
  expect(await countTexts()).toBe(1);
});

test('sem rede já na chamada da sessão: a falha é da tela, com o menu, e "Tentar de novo" traz a lista', async ({
  page,
  consoleGuard,
}) => {
  consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
  await login(page);
  await createText(page, 'Texto depois da queda', 'Hello there.');
  await page.getByRole('link', { name: 'Ajustes', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();

  await page.route('**/_serverFn/**', (route) => route.abort('failed'));
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  // A troca de tela não espera a conferência da sessão: a casca fica e o erro é o da lista.
  await expect(page.getByText('Não foi possível carregar os textos')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Menu lateral' })).toBeVisible();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(page.getByText('Something went wrong!')).toHaveCount(0);
  await page.unroute('**/_serverFn/**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('link', { name: 'Texto depois da queda' })).toBeVisible();
});

test('texto inexistente: "Texto não encontrado" com link para Textos', async ({ page }) => {
  await login(page);
  await page.goto('/textos/019e0000-0000-7000-8000-000000000000/editar');
  await expect(page.getByRole('heading', { name: 'Texto não encontrado', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
});

test('voltar à lista mostra o texto que outra aba criou depois (a lista nunca vem só do cache)', async ({ page }) => {
  await login(page);
  await createText(page, 'Texto antigo', 'Hello there.');
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'Texto antigo' })).toBeVisible();

  const other = await page.context().newPage();
  await other.goto('/textos/novo');
  await other.getByRole('textbox', { name: 'Título' }).fill('Texto da outra aba');
  await other.getByRole('button', { name: 'Salvar' }).click();
  await expect(other.getByRole('status')).toHaveText('Salvo');
  await other.close();

  await page.getByRole('link', { name: 'Ajustes', exact: true }).first().click();
  await expect(page).toHaveURL(/\/ajustes$/);
  await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'Texto da outra aba' })).toBeVisible();
  await expect(page.locator('p', { hasText: /^2 textos$/ })).toBeVisible();
});

for (const [name, open, heading] of [
  ['o detalhe', (page: Page) => page.getByRole('link', { name: 'Texto que abre' }).click(), 'Texto que abre'],
  ['o texto novo', (page: Page) => page.getByRole('link', { name: 'Novo texto' }).click(), 'Novo texto'],
] as const) {
  test(`falha de rede ao abrir ${name}: mensagem em português e "Tentar de novo" carrega`, async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/Failed to load resource|ERR_FAILED|Failed to fetch/);
    await login(page);
    await createText(page, 'Texto que abre', 'Hello there.');
    await page.getByRole('link', { name: 'Textos', exact: true }).first().click();
    await expect(page.getByRole('link', { name: 'Texto que abre' })).toBeVisible();

    // A primeira chamada da navegação é a da sessão; as seguintes, os dados da tela, falham.
    let calls = 0;
    await page.route('**/_serverFn/**', (route) => {
      calls += 1;
      return calls === 1 ? route.continue() : route.abort('failed');
    });
    await open(page);
    await expect(page.getByText('Não foi possível carregar o texto', { exact: true })).toBeVisible();
    await expect(page.getByText('Confira a conexão e tente de novo.')).toBeVisible();
    await expect(page.getByText('Something went wrong!')).toHaveCount(0);
    await page.unroute('**/_serverFn/**');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
  });
}
