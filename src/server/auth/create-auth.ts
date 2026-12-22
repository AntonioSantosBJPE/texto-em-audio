import { type BetterAuthPlugin, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { newId } from '../../shared/lib/id';
import * as schema from '../db/schema';
import { describeError, logEvent, maskText } from '../log';
import { baseAuthOptions } from './options';

export type AuthSettings = {
  // Qualquer instância do Drizzle (o app usa o pool; os testes usam a transação do teste).
  db: Parameters<typeof drizzleAdapter>[0];
  secret: string;
  appUrl: string;
  secureCookies: boolean;
  plugins?: BetterAuthPlugin[];
};

// O log do Better Auth passa pelo nosso: a mensagem pode ser a do banco, com o token ou o e-mail nos parâmetros, e os
// argumentos levam objetos com dados do usuário. Só o texto mascarado e a descrição dos erros vão.
function logAuth(level: 'debug' | 'info' | 'warn' | 'error', message: unknown, ...args: unknown[]): void {
  logEvent(level === 'error' ? 'error' : 'warn', 'auth.log', {
    message: typeof message === 'string' ? maskText(message) : undefined,
    errors: [message, ...args].filter((value) => value instanceof Error).map(describeError),
  });
}

// Sem acesso ao ambiente aqui: scripts de terminal e testes montam a própria instância.
export function createAuth({ db, secret, appUrl, secureCookies, plugins = [] }: AuthSettings) {
  const auth = betterAuth({
    ...baseAuthOptions,
    secret,
    baseURL: appUrl,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    logger: { log: logAuth },
    // Sem isto o roteador do better-call escreve o erro inesperado inteiro no console. Assim ele sobe até aqui.
    onAPIError: { throw: true },
    advanced: {
      ...baseAuthOptions.advanced,
      // O id é sempre do app (UUID v7); o banco não tem default.
      database: { generateId: () => newId() },
      // Secure fora do dev; em dev (http://localhost) o navegador recusaria.
      useSecureCookies: secureCookies,
    },
    plugins,
  });
  const handler = async (request: Request): Promise<Response> => {
    try {
      return await auth.handler(request);
    } catch (error) {
      logEvent('error', 'auth.request_failed', describeError(error));
      return new Response(null, { status: 500 });
    }
  };
  return { ...auth, handler, fetch: handler };
}

export type Auth = ReturnType<typeof createAuth>;
