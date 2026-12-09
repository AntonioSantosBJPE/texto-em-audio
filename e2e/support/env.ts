import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const E2E_PORT = Number(process.env.E2E_PORT ?? 45173);
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;
export const E2E_DB_NAME = 'app_e2e';

// A conta do seed no e2e: frases de teste, nada que pareça segredo.
export const E2E_USER = { email: 'e2e@exemplo.com', password: 'frase de teste do e2e' } as const;

const DEFAULT_TEST_DATABASE_URL = 'postgres://app:app@localhost:55441/app_test';

// Lê o .env sem carregá-lo em process.env: o banco de desenvolvimento nunca pode vazar para o e2e.
export function testDatabaseUrl(): string {
  const fromFile = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).TEST_DATABASE_URL : undefined;
  return process.env.TEST_DATABASE_URL ?? fromFile ?? DEFAULT_TEST_DATABASE_URL;
}

export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}
