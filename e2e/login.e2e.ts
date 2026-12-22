import { fillAndSubmit, login } from './support/auth';
import { E2E_USER } from './support/env';
import { expect, test } from './support/fixtures';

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
