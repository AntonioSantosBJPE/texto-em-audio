import type { Page } from '@playwright/test';
import { login } from './support/auth';
import { axeViolations } from './support/axe';
import { resetSettings } from './support/db';
import { expect, test } from './support/fixtures';

test.beforeEach(resetSettings);
test.afterEach(resetSettings);

const goal = (page: Page) => page.getByRole('group', { name: 'Meta diária' });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu lateral' });

async function open(page: Page) {
  await login(page);
  await page.goto('/ajustes');
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
}

test('C-07: mudar a meta e navegar sai logo e, na volta, com o envio em curso, o valor antigo nunca aparece', async ({
  page,
}) => {
  // Segura a resposta do POST: a rede lenta que deixa o envio "em curso" quando a pessoa volta à tela.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sentAt: number[] = [];
  await open(page);
  // Só depois de abrir: o POST que a Hoje faz logo depois do login entraria na contagem.
  await page.route('**/_serverFn/**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    sentAt.push(Date.now());
    await held;
    return route.continue();
  });
  await expect(goal(page)).toContainText('20 min');
  const clickedAt = Date.now();
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await expect(goal(page)).toContainText('25 min');
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);

  // (a) o envio sai com a tela, bem antes do debounce de 500 ms.
  await expect.poll(() => sentAt.length).toBe(1);
  expect((sentAt[0] ?? Number.POSITIVE_INFINITY) - clickedAt).toBeLessThan(350);

  // (b) o valor antigo não pode aparecer em nenhum momento depois de voltar.
  await page.evaluate(() => {
    const seen = { old: false };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    new MutationObserver(() => {
      if (document.body.textContent?.includes('20 min')) seen.old = true;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  // Espera fixa de propósito: com o envio preso não há o que aguardar, e só o tempo prova que o valor antigo não aparece.
  await page.waitForTimeout(800);
  // Recarregar antes de o envio chegar leria a meta antiga do servidor.
  const saved = page.waitForResponse((response) => response.request().method() === 'POST');
  release();
  await saved;
  await expect(goal(page)).toContainText('25 min');
  expect(await page.evaluate(() => (window as unknown as { __seen: { old: boolean } }).__seen.old)).toBe(false);
  await page.reload();
  await expect(goal(page)).toContainText('25 min');
});

test('C-07: mudar a meta e clicar em Sair antes dos 500 ms não perde a mudança', async ({ page }) => {
  await open(page);
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.waitForURL(/\/login/);
  await login(page);
  await page.goto('/ajustes');
  await expect(goal(page)).toContainText('25 min');
});

test('C-07: idioma escolhido no Select fica salvo e o aviso aparece e some', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('status')).toHaveText('');
  await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
  await page.getByRole('option', { name: 'Espanhol' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
  await expect(page.getByRole('status')).toHaveText('', { timeout: 5000 });
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Idioma dos textos' })).toHaveText(/Espanhol/);
});

test('C-08: o tema aplica na hora e continua depois de navegar e recarregar', async ({ page, context, baseURL }) => {
  await open(page);
  const html = page.locator('html');
  await page.getByRole('button', { name: 'Escuro' }).click();
  await expect(html).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(html).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  await expect(page.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true');

  // O servidor já entrega a classe (sem piscar) e ela sobrevive ao recarregamento.
  const served = await (await page.request.get('/ajustes')).text();
  expect(served.match(/<html[^>]*>/)?.[0]).toMatch(/\bdark\b/);
  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);

  await page.getByRole('button', { name: 'Claro' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(html).not.toHaveClass(/\bdark\b/);
  const cookies = await context.cookies(baseURL ?? '');
  expect(cookies.find((cookie) => cookie.name === 'theme')?.value).toBe('light');
});

test('C-08: escuro → sistema num aparelho escuro mantém a classe depois de navegar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await page.getByRole('button', { name: 'Claro' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await page.getByRole('button', { name: 'Sistema' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('C-09: o HTML do servidor já traz os valores salvos, sem nova busca na hidratação', async ({ page }) => {
  await open(page);
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);

  const served = await (await page.request.get('/ajustes')).text();
  expect(served).toContain('30 min');

  const serverFnCalls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/')) serverFnCalls.push(request.url());
  });
  await page.goto('/ajustes');
  await expect(goal(page)).toContainText('30 min');
  expect(serverFnCalls).toEqual([]);
});

test('abrir o Select no build não viola o CSP e tudo funciona por teclado', async ({ page }) => {
  await open(page);
  const trigger = page.getByRole('combobox', { name: 'Idioma da tradução' });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Inglês' })).toHaveAttribute('data-disabled', '');
  await page.keyboard.press('Escape');
  await goal(page).getByRole('button', { name: 'Menos' }).focus();
  await page.keyboard.press('Enter');
  await expect(goal(page)).toContainText('15 min');
});

test('duas abas: com a tela desatualizada, a última escolha de idioma vale e a meta não trava', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await other.goto('/ajustes');
  await expect(other.getByRole('combobox', { name: 'Idioma da tradução' })).toHaveText(/Português/);

  // B troca a tradução para Espanhol (en → es); A continua mostrando en → pt-BR.
  await other.getByRole('combobox', { name: 'Idioma da tradução' }).click();
  await other.getByRole('option', { name: 'Espanhol' }).click();
  await expect(other.getByRole('status')).toHaveText(/Alterações salvas/);

  // A, desatualizada, escolhe Espanhol para os textos: o par que vale é a última escolha (es → pt-BR).
  await page.getByRole('combobox', { name: 'Idioma dos textos' }).click();
  await page.getByRole('option', { name: 'Espanhol' }).click();
  await goal(page).getByRole('button', { name: 'Mais' }).click();
  await expect(page.getByRole('status')).toHaveText(/Alterações salvas/);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Idioma dos textos' })).toHaveText(/Espanhol/);
  await expect(page.getByRole('combobox', { name: 'Idioma da tradução' })).toHaveText(/Português/);
  await expect(goal(page)).toContainText('25 min');
});

test('C-08: tema Sistema acompanha o aparelho com o app aberto, em outra tela; claro não', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  const html = page.locator('html');
  await page.getByRole('button', { name: 'Sistema' }).click();
  await menu(page).getByRole('link', { name: 'Textos' }).click();
  await expect(page).toHaveURL(/\/textos$/);
  await expect(html).not.toHaveClass(/\bdark\b/);

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).not.toHaveClass(/\bdark\b/);

  await menu(page).getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Claro' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).not.toHaveClass(/\bdark\b/);
});

test('C-11: título com 40 px no desktop e 32 px no celular, como no protótipo', async ({ page }) => {
  await open(page);
  const title = page.getByRole('heading', { name: 'Ajustes', level: 1 });
  const size = () => title.evaluate((node) => getComputedStyle(node).fontSize);
  await expect.poll(size).toBe('40px');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(size).toBe('32px');
});

const typeSwitch = (page: Page, name: 'Escuta' | 'Leitura') => page.getByRole('switch', { name });
const saved = (page: Page) => expect(page.getByRole('status')).toHaveText(/Alterações salvas/);

test('2.1c C-03: limites, ordem e tipos salvos continuam depois de recarregar', async ({ page }) => {
  await open(page);
  const fresh = page.getByRole('group', { name: 'Novos por dia' });
  const reviews = page.getByRole('group', { name: 'Revisões por dia' });
  await fresh.getByRole('button', { name: 'Mais' }).click();
  await reviews.getByRole('button', { name: 'Menos' }).click();
  await page.getByRole('button', { name: 'No fim' }).click();
  await typeSwitch(page, 'Leitura').click();
  await saved(page);

  await page.reload();
  await expect(fresh).toContainText('25');
  await expect(reviews).toContainText('175');
  await expect(page.getByRole('button', { name: 'No fim' })).toHaveAttribute('aria-pressed', 'true');
  await expect(typeSwitch(page, 'Leitura')).toHaveAttribute('aria-checked', 'false');
  await expect(typeSwitch(page, 'Escuta')).toHaveAttribute('aria-checked', 'true');
});

test('2.1c D9: pelo teclado, o último tipo ligado recebe o foco, diz o motivo e não desliga', async ({ page }) => {
  await open(page);
  const listening = typeSwitch(page, 'Escuta');
  const reading = typeSwitch(page, 'Leitura');
  await listening.focus();
  await page.keyboard.press('Space');
  await expect(listening).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Tab');
  await expect(reading).toBeFocused();
  await expect(reading).toHaveAttribute('aria-disabled', 'true');
  await expect(reading).toHaveAccessibleDescription('Pelo menos um tipo precisa ficar ligado.');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(reading).toHaveAttribute('aria-checked', 'true');
  await saved(page);

  await page.reload();
  await expect(listening).toHaveAttribute('aria-checked', 'false');
  await expect(reading).toHaveAttribute('aria-checked', 'true');
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  // O aviso de "salvo" aparece com o tema; o axe mede a tela em repouso, depois que ele some.
  await expect(page.getByRole('status')).toHaveText('', { timeout: 5000 });
  expect(await axeViolations(page)).toEqual([]);
});

test('2.1c D9: duas abas desligando um tipo cada uma, a segunda vê o seu voltar ligado', async ({ page, context }) => {
  await open(page);
  const other = await context.newPage();
  await other.goto('/ajustes');
  await typeSwitch(other, 'Leitura').click();
  await saved(other);

  await typeSwitch(page, 'Escuta').click();
  await expect(typeSwitch(page, 'Leitura')).toHaveAttribute('aria-checked', 'false');
  await expect(typeSwitch(page, 'Escuta')).toHaveAttribute('aria-checked', 'true');
  await expect(typeSwitch(page, 'Escuta')).toHaveAttribute('aria-disabled', 'true');
});
