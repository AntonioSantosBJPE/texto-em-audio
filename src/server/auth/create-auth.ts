import { type BetterAuthPlugin, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { newId } from '../../shared/lib/id';
import * as schema from '../db/schema';
import { baseAuthOptions } from './options';

export type AuthSettings = {
  // Qualquer instância do Drizzle (o app usa o pool; os testes usam a transação do teste).
  db: Parameters<typeof drizzleAdapter>[0];
  secret: string;
  appUrl: string;
  secureCookies: boolean;
  plugins?: BetterAuthPlugin[];
};

// Sem acesso ao ambiente aqui: scripts de terminal e testes montam a própria instância.
export function createAuth({ db, secret, appUrl, secureCookies, plugins = [] }: AuthSettings) {
  return betterAuth({
    ...baseAuthOptions,
    secret,
    baseURL: appUrl,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    advanced: {
      ...baseAuthOptions.advanced,
      // O id é sempre do app (UUID v7); o banco não tem default.
      database: { generateId: () => newId() },
      // Secure fora do dev; em dev (http://localhost) o navegador recusaria.
      useSecureCookies: secureCookies,
    },
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
