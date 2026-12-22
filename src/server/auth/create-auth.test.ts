import { createHmac } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../db/schema';
import { createAuth } from './create-auth';

const APP_URL = 'http://localhost:5173';
const SECRET = 'x'.repeat(32);
const TOKEN = 'token-da-sessao-secreto';
const EMAIL = 'pessoa-secreta@exemplo.com';

// Ninguém escuta nesta porta: toda consulta falha com o erro do Drizzle, que leva os parâmetros.
const pool = new pg.Pool({ connectionString: 'postgres://app:senha-do-banco@127.0.0.1:1/app' });
const auth = createAuth({ db: drizzle(pool, { schema }), secret: SECRET, appUrl: APP_URL, secureCookies: false });

describe('B2: o log do Better Auth', () => {
  let written: string[];
  beforeEach(() => {
    written = [];
    const keep = (...args: unknown[]) => {
      written.push(args.map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack}` : String(arg))).join(' '));
    };
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      keep(chunk);
      return true;
    });
    for (const method of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, method).mockImplementation(keep);
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => pool.end());

  const expectClean = () => {
    const logged = written.join('\n');
    expect(logged).toContain('session');
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain('senha-do-banco');
  };

  // Assinado como o Better Auth assina (HMAC do token com o segredo); sem a assinatura certa nem há consulta.
  const signature = createHmac('sha256', SECRET).update(TOKEN).digest('base64');
  const cookie = `better-auth.session_token=${encodeURIComponent(`${TOKEN}.${signature}`)}`;

  it('a leitura da sessão que falha pela rota responde 500 e loga sem o token', async () => {
    const response = await auth.handler(new Request(`${APP_URL}/api/auth/get-session`, { headers: { cookie } }));
    expect(response.status).toBe(500);
    expectClean();
  });

  it('o login que falha pela rota responde 500 e loga sem o e-mail', async () => {
    const response = await auth.handler(
      new Request(`${APP_URL}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: APP_URL },
        body: JSON.stringify({ email: EMAIL, password: 'uma frase de teste longa' }),
      }),
    );
    expect(response.status).toBe(500);
    const logged = written.join('\n');
    expect(logged).toContain('from \\"user\\"');
    expect(logged).not.toContain(EMAIL);
  });

  it('a leitura da sessão chamada pelo servidor loga sem o token', async () => {
    const headers = new Headers({ cookie });
    await expect(auth.api.getSession({ headers })).rejects.toThrow();
    expectClean();
  });

  it('a mensagem que o Better Auth escreve sai mascarada', async () => {
    const { logger } = await auth.$context;
    logger.error(`falha em session: valor "${TOKEN}" de "${EMAIL}" em postgres://app:senha-do-banco@banco/app`);
    expectClean();
  });
});
