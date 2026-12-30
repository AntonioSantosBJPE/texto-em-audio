import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Fora da faixa efêmera do Linux (32768 a 60999), onde uma conexão de saída qualquer pode estar segurando a porta.
export const DEFAULT_E2E_PORT = 25173;
export const E2E_PORT = Number(process.env.E2E_PORT ?? DEFAULT_E2E_PORT);
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;

// Fila do `pnpm e2e:lanes`: cada uma tem banco, bucket e chave próprios. Sem E2E_LANE, os nomes de sempre.
// O valor entra em nome de banco (SQL sem parâmetro), por isso só um dígito de 1 a 4.
export function parseLane(value: string | undefined): string {
  if (value === undefined) return '';
  if (!/^[1-4]$/.test(value)) throw new Error(`E2E_LANE inválido (${JSON.stringify(value)}): use um dígito de 1 a 4.`);
  return value;
}

export const E2E_LANE = parseLane(process.env.E2E_LANE);
export const E2E_DB_NAME = `app_e2e${E2E_LANE}`;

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
