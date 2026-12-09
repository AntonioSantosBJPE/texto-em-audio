// Só para `pnpm db:auth-schema`: o CLI do Better Auth só emite colunas `uuid` com generateId "uuid".
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { baseAuthOptions } from '../src/server/auth/options';

export const auth = betterAuth({
  ...baseAuthOptions,
  database: drizzleAdapter({}, { provider: 'pg' }),
  advanced: { database: { generateId: 'uuid' } },
});
