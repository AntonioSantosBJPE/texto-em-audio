import { spawnSync } from 'node:child_process';
import { Client } from 'pg';
import { E2E_DB_NAME, E2E_ORIGIN, E2E_USER, testDatabaseUrl, withDatabase } from './env';
import { e2eStorageConfig } from './storage';

export const SECOND_USER = { email: 'segundo@exemplo.com', name: 'Segundo', password: E2E_USER.password } as const;

const databaseUrl = () => withDatabase(testDatabaseUrl(), E2E_DB_NAME);

// Uma segunda conta no banco do e2e, criada pelo mesmo script que cria contas de verdade. O segredo é só para o script
// subir; o app do e2e tem o dele.
export function createSecondUser(): void {
  // O script valida o ambiente inteiro antes de criar a conta: sem isto ele só rodava onde houvesse um .env.
  const storage = e2eStorageConfig();
  const result = spawnSync(
    'node',
    [
      '--import',
      './scripts/register-resolver.mjs',
      'scripts/user-create.ts',
      '--email',
      SECOND_USER.email,
      '--name',
      SECOND_USER.name,
    ],
    {
      input: `${SECOND_USER.password}\n`,
      encoding: 'utf8',
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl(),
        APP_URL: E2E_ORIGIN,
        BETTER_AUTH_SECRET: 'segredo-so-para-o-script-criar-a-conta-do-e2e',
        S3_ENDPOINT: storage.endpoint,
        S3_REGION: storage.region,
        S3_BUCKET: storage.bucket,
        S3_ACCESS_KEY_ID: storage.accessKeyId,
        S3_SECRET_ACCESS_KEY: storage.secretAccessKey,
      },
    },
  );
  if (result.status !== 0) throw new Error(`user-create falhou:\n${result.stdout}\n${result.stderr}`);
}

export async function removeSecondUser(): Promise<void> {
  const client = new Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    const who = `(select id from "user" where email = '${SECOND_USER.email}')`;
    await client.query(`delete from session where user_id = ${who}`);
    await client.query(`delete from account where user_id = ${who}`);
    await client.query(`delete from "user" where email = '${SECOND_USER.email}'`);
  } finally {
    await client.end();
  }
}
