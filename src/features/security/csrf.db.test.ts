import { beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '@/server/db/schema';
import { useTestDb } from '@/server/db/test-db';

const APP_URL = 'http://app.test:5173';
vi.mock('@/server/env', () => ({
  env: { APP_URL: 'http://app.test:5173', S3_ENDPOINT: 'http://storage.test:3900/b' },
}));

const { createAccount } = await import('@/server/auth/accounts');
const { createAuth } = await import('@/server/auth/create-auth');
const { startInstance } = await import('@/start');

const PASSWORD = 'uma frase de teste longa';

type Ctx = { request: Request; handlerType: 'serverFn' | 'router'; pathname: string; context: object };
type Step = (ctx: Ctx & { next: (options?: object) => Promise<unknown> }) => Promise<unknown>;

// Roda os middlewares de requisição de `src/start.ts` (os reais) em volta de um terminal, como o Start faz.
async function throughStart(request: Request, handlerType: Ctx['handlerType'], terminal: () => Promise<Response>) {
  const options = await startInstance.getOptions();
  const steps = (options.requestMiddleware ?? []).map((m) => m.options.server as unknown as Step);
  const pathname = new URL(request.url).pathname;
  const call = async (index: number): Promise<unknown> => {
    const step = steps[index];
    if (!step) return { response: await terminal() };
    return step({ request, handlerType, pathname, context: {}, next: () => call(index + 1) });
  };
  const result = await call(0);
  return result instanceof Response ? result : (result as { response: Response }).response;
}

describe('CSRF em src/start.ts', () => {
  const getDb = useTestDb();
  let auth: ReturnType<typeof createAuth>;
  beforeEach(async () => {
    auth = createAuth({ db: getDb(), secret: 'x'.repeat(32), appUrl: APP_URL, secureCookies: false });
    await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: PASSWORD });
  });

  const signIn = (headers: Record<string, string>) =>
    throughStart(
      new Request(`${APP_URL}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.0.1', ...headers },
        body: JSON.stringify({ email: 'eu@exemplo.com', password: PASSWORD }),
      }),
      'router',
      () =>
        auth.handler(
          new Request(`${APP_URL}/api/auth/sign-in/email`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: APP_URL, 'x-forwarded-for': '10.9.0.1' },
            body: JSON.stringify({ email: 'eu@exemplo.com', password: PASSWORD }),
          }),
        ),
    );

  const serverFn = (method: string, headers: Record<string, string>) =>
    throughStart(
      new Request(`${APP_URL}/_serverFn/abc`, { method, headers }),
      'serverFn',
      async () => new Response('ok'),
    );

  describe('server function', () => {
    it.each(['POST', 'GET'])('recusa %s de outra origem (Origin)', async (method) => {
      expect((await serverFn(method, { origin: 'https://evil.test' })).status).toBe(403);
    });
    it.each(['POST', 'GET'])('recusa %s com Sec-Fetch-Site cross-site', async (method) => {
      expect((await serverFn(method, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    });
    it('aceita a origem do app', async () => {
      expect((await serverFn('POST', { origin: APP_URL })).status).toBe(200);
    });
    it('compara com APP_URL, não com a URL da requisição (atrás do proxy)', async () => {
      const response = await throughStart(
        new Request('http://interno:3000/_serverFn/abc', { method: 'POST', headers: { origin: APP_URL } }),
        'serverFn',
        async () => new Response('ok'),
      );
      expect(response.status).toBe(200);
      const other = await throughStart(
        new Request('http://interno:3000/_serverFn/abc', {
          method: 'POST',
          headers: { origin: 'http://interno:3000' },
        }),
        'serverFn',
        async () => new Response('ok'),
      );
      expect(other.status).toBe(403);
    });
  });

  describe('/api/auth/sign-in/email', () => {
    it('recusa POST de outra origem sem tocar no login', async () => {
      expect((await signIn({ origin: 'https://evil.test' })).status).toBe(403);
    });
    it('recusa Sec-Fetch-Site cross-site', async () => {
      expect((await signIn({ origin: APP_URL, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    });
    it('recusa GET de outra origem em /api/auth', async () => {
      const response = await throughStart(
        new Request(`${APP_URL}/api/auth/get-session`, { headers: { origin: 'https://evil.test' } }),
        'router',
        async () => new Response('ok'),
      );
      expect(response.status).toBe(403);
    });
    it('aceita a origem do app e o login funciona', async () => {
      const response = await signIn({ origin: APP_URL });
      expect(response.status).toBe(200);
      expect(await getDb().select().from(user)).toHaveLength(1);
    });
  });

  it('páginas (GET de navegação de outro site) não passam pelo CSRF', async () => {
    const response = await throughStart(
      new Request(`${APP_URL}/login`, { headers: { 'sec-fetch-site': 'cross-site' } }),
      'router',
      async () => new Response('ok'),
    );
    expect(response.status).toBe(200);
  });
});
