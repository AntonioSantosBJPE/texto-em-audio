import { beforeEach, describe, expect, it } from 'vitest';
import { session, user } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { AccountError, createAccount, resetPassword } from './accounts';
import { type Auth, createAuth } from './create-auth';

const APP_URL = 'http://localhost:5173';
const PASSWORD = 'uma frase de teste longa';
describe('Better Auth', () => {
  const getDb = useTestDb();

  let auth: Auth;
  beforeEach(() => {
    auth = createAuth({ db: getDb(), secret: 'x'.repeat(32), appUrl: APP_URL, secureCookies: false });
  });

  let ipCounter = 0;
  // Cada chamada usa um IP novo: o limite de tentativas é por IP e vive na memória do processo.
  const newIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

  function post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return auth.handler(
      new Request(`${APP_URL}/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: APP_URL, ...headers },
        body: JSON.stringify(body),
      }),
    );
  }

  const signIn = (email: string, password: string, ip = newIp()) =>
    post('/sign-in/email', { email, password }, { 'x-forwarded-for': ip });

  describe('criação de conta (C-01)', () => {
    it('cria a conta e permite login com a senha', async () => {
      await createAccount(auth, { email: 'Eu@Exemplo.com', name: 'Eu', password: PASSWORD });
      const response = await signIn('eu@exemplo.com', PASSWORD);
      expect(response.status).toBe(200);
    });

    it('recusa o mesmo e-mail duas vezes, ignorando maiúsculas', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      await expect(createAccount(auth, { email: 'EU@exemplo.com', name: 'Eu', password: PASSWORD })).rejects.toThrow(
        /Já existe/,
      );
    });

    it('recusa senha curta e não grava nada', async () => {
      await expect(createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: 'curta' })).rejects.toThrow(
        AccountError,
      );
      expect(await getDb().select().from(user)).toHaveLength(0);
    });

    it('o cadastro pela API fica desligado', async () => {
      const response = await post('/sign-up/email', { email: 'x@exemplo.com', name: 'X', password: PASSWORD });
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(await getDb().select().from(user)).toHaveLength(0);
    });
  });

  describe('login (C-02)', () => {
    beforeEach(async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
    });

    it('login certo cria sessão no banco e cookie httpOnly, SameSite=Lax, de 30 dias', async () => {
      const response = await signIn('eu@exemplo.com', PASSWORD);
      expect(response.status).toBe(200);
      const cookie = response.headers.getSetCookie().find((c) => c.includes('session_token'));
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Max-Age=2592000/i);
      expect(await getDb().select().from(session)).toHaveLength(1);
    });

    it('senha errada e e-mail inexistente dão a mesma resposta, sem sessão', async () => {
      const wrongPassword = await signIn('eu@exemplo.com', 'frase errada de teste');
      const unknownEmail = await signIn('nao@exemplo.com', PASSWORD);
      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
      expect(await getDb().select().from(session)).toHaveLength(0);
    });
  });

  describe('troca de senha (C-05)', () => {
    it('a antiga deixa de valer, a nova vale e as sessões caem', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      const first = await signIn('eu@exemplo.com', PASSWORD);
      const cookie =
        first.headers
          .getSetCookie()
          .find((c) => c.includes('session_token'))
          ?.split(';')[0] ?? '';
      const before = await auth.api.getSession({ headers: new Headers({ cookie }) });
      expect(before?.user.email).toBe('eu@exemplo.com');

      await resetPassword(auth, { email: 'EU@exemplo.com', password: 'outra frase de teste longa' });

      expect((await signIn('eu@exemplo.com', PASSWORD)).status).toBe(401);
      expect((await signIn('eu@exemplo.com', 'outra frase de teste longa')).status).toBe(200);
      expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
      // A sessão da primeira entrada foi apagada; só resta a do login novo.
      expect(await getDb().select().from(session)).toHaveLength(1);
    });

    it('recusa senha curta e conta inexistente', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      await expect(resetPassword(auth, { email: 'eu@exemplo.com', password: 'curta' })).rejects.toThrow(AccountError);
      await expect(resetPassword(auth, { email: 'ninguem@exemplo.com', password: PASSWORD })).rejects.toThrow(
        /Não existe/,
      );
    });
  });

  describe('política de senha', () => {
    it('o Better Auth exige 12 caracteres, como os scripts de conta', async () => {
      const ctx = await auth.$context;
      expect(ctx.password.config.minPasswordLength).toBe(12);
    });
  });

  describe('limite de tentativas (C-06)', () => {
    it('responde 429 depois de 5 tentativas erradas do mesmo IP, e outro IP continua livre', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      const ip = newIp();
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) {
        // biome-ignore lint/performance/noAwaitInLoops: a ordem das tentativas é o que se testa
        statuses.push((await signIn('eu@exemplo.com', 'frase errada de teste', ip)).status);
      }
      expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
      // Nem a senha certa passa enquanto o limite vale.
      expect((await signIn('eu@exemplo.com', PASSWORD, ip)).status).toBe(429);
      expect((await signIn('eu@exemplo.com', PASSWORD, newIp())).status).toBe(200);
    });
  });

  describe('sessão', () => {
    it('apagar a sessão (sair) derruba o cookie', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      const login = await signIn('eu@exemplo.com', PASSWORD);
      const cookie =
        login.headers
          .getSetCookie()
          .find((c) => c.includes('session_token'))
          ?.split(';')[0] ?? '';
      const out = await post('/sign-out', {}, { cookie });
      expect(out.status).toBe(200);
      expect(await getDb().select().from(session)).toHaveLength(0);
      expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    });

    it('com sessão ativa, só entrar, sair e ler a sessão respondem; o resto é 404', async () => {
      await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
      const login = await signIn('eu@exemplo.com', PASSWORD);
      const cookie =
        login.headers
          .getSetCookie()
          .find((c) => c.includes('session_token'))
          ?.split(';')[0] ?? '';
      const get = (path: string) =>
        auth.handler(new Request(`${APP_URL}/api/auth${path}`, { headers: { cookie, origin: APP_URL } }));
      expect((await get('/get-session')).status).toBe(200);
      const gets = ['/list-sessions', '/list-accounts', '/account-info'];
      expect(await Promise.all(gets.map(async (path) => (await get(path)).status))).toEqual(gets.map(() => 404));
      const posts = [
        '/update-user',
        '/change-password',
        '/revoke-session',
        '/revoke-sessions',
        '/revoke-other-sessions',
        '/delete-user',
        '/update-session',
      ];
      const statuses = await Promise.all(posts.map(async (path) => (await post(path, {}, { cookie })).status));
      expect(statuses).toEqual(posts.map(() => 404));
    });
  });
});
