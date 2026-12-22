import type { BrowserContext, Page } from '@playwright/test';
import { fillAndSubmit, login } from './support/auth';
import { expireSessions, resetSettings, resetTexts, saveElsewhere, setDailyGoal } from './support/db';
import { E2E_USER } from './support/env';
import { expect, test } from './support/fixtures';
import { createSecondUser, removeSecondUser, SECOND_USER } from './support/second-user';
import { holdSessionCheck, openFromMenu, watchLoadError } from './support/session';
import { createText } from './support/texts';

const menu = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name });

test('senha errada mostra o erro e fica no login', async ({ page, consoleGuard }) => {
  // O 401 da tentativa errada aparece no console do navegador como "Failed to load resource".
  consoleGuard.allow(/status of 401.*\/api\/auth\/sign-in\/email/);
  await page.goto('/login');
  await fillAndSubmit(page, 'uma senha qualquer errada');
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await expect(page).toHaveURL(/\/login$/);
});

test('antes de a página hidratar o login não envia nada, e o preenchido vale quando ela fica pronta', async ({
  page,
}) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(request.url()));
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\.js(\?|$)/, async (route) => {
    await held;
    await route.continue();
  });

  // Pelo frame: o `page.goto` das fixtures espera a hidratação, que aqui está retida de propósito.
  await page.mainFrame().goto('/login', { waitUntil: 'commit' });
  const button = page.getByRole('button', { name: 'Entrar' });
  const email = page.getByLabel('E-mail');
  const password = page.getByLabel('Senha', { exact: true });
  await expect.soft(button).toBeDisabled();
  await email.fill(E2E_USER.email);
  await password.fill(E2E_USER.password);
  await password.press('Enter');

  release();
  await expect(button).toBeEnabled();
  expect(requested.filter((url) => /[?&](email|password)=/.test(url))).toEqual([]);
  await expect(email).toHaveValue(E2E_USER.email);
  await button.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();
});

test('senha certa leva a Hoje, a sessão sobrevive ao recarregar e "Sair" volta ao login', async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Hoje', level: 1 })).toBeVisible();

  await page.getByRole('navigation', { name: 'Menu lateral' }).getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);

  // Depois de sair, a rota protegida volta a pedir o login.
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('rota protegida sem sessão vai ao login e, depois de entrar, volta à rota pedida', async ({ page }) => {
  await page.goto('/textos');
  await expect(page).toHaveURL(/\/login\?redirect=%2Ftextos$/);
  await fillAndSubmit(page, 'frase de teste do e2e');
  await expect(page).toHaveURL(/\/textos$/);
  await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
});

test.describe('1.11b, C-14: a troca de tela não espera a conferência da sessão', () => {
  test.afterEach(async () => {
    await resetSettings();
    await removeSecondUser();
  });

  test('a tela troca com a conferência retida', async ({ page }) => {
    await login(page);
    const session = await holdSessionCheck(page);
    await openFromMenu(page, 'Textos');
    await expect(page).toHaveURL(/\/textos$/);
    expect(session.held()).toBe(1);
    await session.release();
  });

  test('sessão vencida numa tela já em cache: a conferência leva ao login e volta à tela', async ({ page }) => {
    await login(page);
    await openFromMenu(page, 'Ajustes');
    const session = await holdSessionCheck(page);
    await expireSessions();
    // Ajustes está em cache: nenhuma leitura além da conferência.
    await openFromMenu(page, 'Ajustes');
    await session.release();
    await expect(page).toHaveURL(/\/login\?redirect=%2Fajustes$/);
    await fillAndSubmit(page, E2E_USER.password);
    await expect(page).toHaveURL(/\/ajustes$/);
    await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
  });

  test('leitura que volta 401 antes da conferência não mostra a tela de erro', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/status of 401/);
    await login(page);
    const session = await holdSessionCheck(page);
    const failed = await watchLoadError(page);
    await expireSessions();
    const refused = page.waitForResponse((response) => response.status() === 401);
    await menu(page, 'Textos').click();
    // A leitura da lista é recusada com a conferência ainda retida.
    await refused;
    await expect.poll(session.held).toBe(1);
    // A carga segue pendente (o esqueleto aparece depois de 1 s): o 401 espera a conferência, não vira tela de erro.
    await expect(page.getByRole('status', { name: 'Carregando os textos' })).toBeVisible();
    await session.release();
    await expect(page).toHaveURL(/\/login\?redirect=%2Ftextos$/);
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    expect(await failed()).toBe(false);
    await fillAndSubmit(page, E2E_USER.password);
    await expect(page).toHaveURL(/\/textos$/);
    await expect(page.getByRole('heading', { name: 'Textos', level: 1 })).toBeVisible();
  });

  test('conta trocada em outra aba: a tela recarrega e nada da conta anterior fica', async ({ page, baseURL }) => {
    createSecondUser();
    await login(page);
    await setDailyGoal(45);
    await openFromMenu(page, 'Ajustes');
    await expect(page.getByText(E2E_USER.email)).toBeVisible();
    await expect(page.getByText('45 min')).toBeVisible();
    await openFromMenu(page, 'Textos');
    await page.evaluate(() => {
      (window as unknown as { __before: boolean }).__before = true;
    });

    // Outra aba: o mesmo pote de cookies passa a ser o da segunda conta.
    const signedIn = await page.context().request.post('/api/auth/sign-in/email', {
      data: { email: SECOND_USER.email, password: SECOND_USER.password },
      headers: { origin: baseURL ?? '' },
    });
    expect(signedIn.ok()).toBe(true);

    await menu(page, 'Ajustes').click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __before?: boolean }).__before))
      .toBeUndefined();
    await expect(page.getByText(SECOND_USER.email)).toBeVisible();
    await expect(page.getByText(E2E_USER.email)).toHaveCount(0);
    await expect(page.getByText('45 min')).toHaveCount(0);
  });
});

test.describe('1.11b, C-14: sessão vencida com o editor sujo e "Continuar editando"', () => {
  test.afterEach(async () => {
    await resetTexts();
  });

  const dialog = (page: Page) => page.getByRole('alertdialog');
  const title = (page: Page) => page.getByRole('textbox', { name: 'Título' });

  // Editor com o título digitado e não salvo, sessão apagada no banco, releitura ao voltar o foco: a ida ao login pergunta
  // e a pessoa fica.
  async function stayAfterExpiry(page: Page) {
    await page.clock.install();
    await login(page);
    const id = await createText(page, 'Fica');
    await page.goto(`/textos/${id}/editar`);
    await title(page).fill('Fica DIGITADO');
    await expireSessions();
    await page.clock.fastForward('00:31');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await dialog(page).getByRole('button', { name: 'Continuar editando' }).click();
    await expect(dialog(page)).toHaveCount(0);
    // Uma leitura recusada não é tentada de novo: cada tentativa faria a pergunta voltar sozinha.
    const again = page
      .waitForRequest((request) => request.url().includes('/_serverFn/'), { timeout: 1_500 })
      .then(
        () => true,
        () => false,
      );
    await page.clock.fastForward('00:10');
    expect(await again).toBe(false);
    return id;
  }

  const signInElsewhere = async (context: BrowserContext, baseURL: string | undefined) => {
    const response = await context.request.post('/api/auth/sign-in/email', {
      data: { email: E2E_USER.email, password: E2E_USER.password },
      headers: { origin: baseURL ?? '' },
    });
    expect(response.ok()).toBe(true);
  };

  test('trocar de passo não leva ao login, e a releitura seguinte volta a perguntar', async ({
    page,
    consoleGuard,
  }) => {
    consoleGuard.allow(/status of 401/);
    const id = await stayAfterExpiry(page);
    await page.locator('#wizard-step-2').click();
    await expect(page).toHaveURL(new RegExp(`/textos/${id}/editar\\?passo=2$`));
    await expect(page.getByRole('button', { name: 'Próximo: áudio' })).toBeVisible();
    await page.locator('#wizard-step-1').click();
    await expect(title(page)).toHaveValue('Fica DIGITADO');
    await page.clock.fastForward('00:31');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await dialog(page).getByRole('button', { name: 'Continuar editando' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(title(page)).toHaveValue('Fica DIGITADO');
  });

  test('com a sessão de volta, "Carregar a versão salva" funciona sem recarregar', async ({
    page,
    context,
    baseURL,
    consoleGuard,
  }) => {
    // O 409 não existe aqui: o conflito vem no corpo. Só a leitura recusada aparece no console.
    consoleGuard.allow(/status of 401/);
    await stayAfterExpiry(page);
    await signInElsewhere(context, baseURL);
    await saveElsewhere('Fica', 'Salvo em outra aba');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await page.getByRole('button', { name: 'Carregar a versão salva' }).click();
    await expect(title(page)).toHaveValue('Salvo em outra aba');
  });

  test('sair depois leva ao login uma vez só, sem perder a pergunta', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/status of 401/);
    await stayAfterExpiry(page);
    await menu(page, 'Textos').click();
    await dialog(page).getByRole('button', { name: 'Sair sem salvar' }).click();
    await expect(page).toHaveURL(/\/login\?redirect=%2Ftextos$/);
    await expect(dialog(page)).toHaveCount(0);
  });
});

test('com a rede toda fora a tela em cache abre e ninguém vai ao login', async ({ page, context, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|net::ERR|Failed to fetch/);
  await login(page);
  await openFromMenu(page, 'Ajustes');
  await openFromMenu(page, 'Textos');
  await context.setOffline(true);
  const attempt = page.waitForEvent('requestfailed', (request) => request.url().includes('/_serverFn/'));
  await openFromMenu(page, 'Ajustes');
  await attempt;
  await expect(page).toHaveURL(/\/ajustes$/);
  await expect(page.getByRole('heading', { name: 'Ajustes', level: 1 })).toBeVisible();
});
