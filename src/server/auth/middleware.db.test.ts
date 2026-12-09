import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestDb } from '../db/test-db';
import { createAccount } from './accounts';
import { type Auth, createAuth } from './create-auth';

// Borda: o `auth` real usa o pool do app; aqui ele aponta para a transação do teste.
const current = vi.hoisted(() => ({ auth: undefined as unknown }));
vi.mock('./auth', () => ({
  auth: { api: { getSession: (options: unknown) => (current.auth as Auth).api.getSession(options as never) } },
}));

const { authed } = await import('./middleware');

type Next = (options?: { context?: { userId: string } }) => Promise<{ context: { userId: string } | undefined }>;

// Roda o `server` do middleware como o Start faz por requisição: `next` é a server function de prova (C-04),
// que devolve o `userId` que recebeu. O Start guarda a requisição em armazenamento global próprio.
function callAuthed(request: Request) {
  const global = globalThis as Record<symbol, { run: <T>(store: object, fn: () => T) => T }>;
  const events = global[Symbol.for('tanstack-start:event-storage')];
  const next: Next = async (options) => ({ context: options?.context });
  const server = authed.options.server as unknown as (options: { next: Next }) => Promise<{ context: unknown }>;
  if (!events) throw new Error('armazenamento de eventos do Start ausente');
  return events.run({ request }, () => server({ next }));
}

describe('authed', () => {
  const getDb = useTestDb();
  let auth: Auth;
  beforeEach(() => {
    auth = createAuth({ db: getDb(), secret: 'x'.repeat(32), appUrl: 'http://localhost:5173', secureCookies: false });
    current.auth = auth;
  });

  it('sem cookie de sessão responde 401', async () => {
    const thrown = await callAuthed(new Request('http://localhost:5173/_serverFn/x')).catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(401);
  });

  it('com cookie inválido responde 401', async () => {
    const request = new Request('http://localhost:5173/_serverFn/x', {
      headers: { cookie: 'better-auth.session_token=inventado.assinatura' },
    });
    const thrown = await callAuthed(request).catch((error: unknown) => error);
    expect((thrown as Response).status).toBe(401);
  });

  it('com sessão válida entrega o userId do servidor', async () => {
    await createAccount(auth, { email: 'eu@exemplo.com', name: 'Eu', password: 'uma frase de teste longa' });
    const login = await auth.handler(
      new Request('http://localhost:5173/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
        body: JSON.stringify({ email: 'eu@exemplo.com', password: 'uma frase de teste longa' }),
      }),
    );
    const cookie =
      login.headers
        .getSetCookie()
        .find((c) => c.includes('session_token'))
        ?.split(';')[0] ?? '';
    const user = await (await auth.$context).internalAdapter.findUserByEmail('eu@exemplo.com');

    const outcome = await callAuthed(new Request('http://localhost:5173/_serverFn/x', { headers: { cookie } }));
    expect(outcome.context).toEqual({ userId: user?.user.id });
  });
});
