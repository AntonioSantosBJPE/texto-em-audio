import { describe, expect, it } from 'vitest';
import { parseEnv } from './env-schema';

const valid = {
  DATABASE_URL: 'postgres://app:app@localhost:55440/app',
  S3_ENDPOINT: 'http://localhost:39000',
  S3_REGION: 'garage',
  S3_BUCKET: 'audio',
  S3_ACCESS_KEY_ID: 'GKabc',
  S3_SECRET_ACCESS_KEY: 'segredo',
  APP_URL: 'http://localhost:5173',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('aceita um ambiente completo', () => {
    expect(parseEnv(valid).S3_BUCKET).toBe('audio');
  });

  it('nomeia a variável faltando', () => {
    const { DATABASE_URL: _omitida, ...rest } = valid;
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL: faltando/);
  });

  it('nomeia a variável inválida sem ecoar o valor', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: 'isto-nao-e-url-segredo123' })).toThrow(/DATABASE_URL: inválida/);
    try {
      parseEnv({ ...valid, DATABASE_URL: 'isto-nao-e-url-segredo123' });
    } catch (error) {
      expect(String(error)).not.toContain('segredo123');
    }
  });

  it('recusa BETTER_AUTH_SECRET curto sem ecoar o valor', () => {
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: 'curto-demais' })).toThrow(/BETTER_AUTH_SECRET: inválida/);
    expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: 'curto-demais' })).not.toThrow(/curto-demais/);
  });

  it('aceita o ambiente sem as variáveis do seed e valida as que vierem', () => {
    expect(parseEnv(valid).SEED_USER_EMAIL).toBeUndefined();
    expect(parseEnv({ ...valid, SEED_USER_EMAIL: 'dev@exemplo.com' }).SEED_USER_EMAIL).toBe('dev@exemplo.com');
    expect(() => parseEnv({ ...valid, SEED_USER_PASSWORD: 'curta' })).toThrow(/SEED_USER_PASSWORD: inválida/);
  });

  it('lista todas as variáveis com problema', () => {
    expect(() => parseEnv({})).toThrow(/S3_BUCKET[\s\S]*APP_URL/);
  });
});
