import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { E2E_DB_NAME, E2E_LANE, E2E_ORIGIN, E2E_PORT, E2E_USER, testDatabaseUrl, withDatabase } from './env';
import { prepareE2eStorage, publishE2eStorage } from './storage';

const READY_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MS = 5000;

function groupAlive(pid: number) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { env, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} falhou:\n${result.stdout}\n${result.stderr}`);
  }
}

// Recria o banco do e2e no Postgres de teste (tmpfs). O de desenvolvimento nunca é tocado.
async function recreateDatabase(adminUrl: string) {
  const client = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error('Banco de teste fora do ar: rode `pnpm db:up`.', { cause });
  }
  try {
    await client.query(`drop database if exists ${E2E_DB_NAME} with (force)`);
    await client.query(`create database ${E2E_DB_NAME}`);
  } finally {
    await client.end();
  }
}

async function waitForServer(server: ChildProcess, output: () => string) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`O app saiu antes de ficar pronto:\n${output()}`);
    try {
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até o app responder
      const response = await fetch(`${E2E_ORIGIN}/login`, { redirect: 'manual' });
      if (response.status === 200) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`O app não respondeu em ${READY_TIMEOUT_MS / 1000}s:\n${output()}`);
}

// Prepara o banco app_e2e (recriado, migrado, semeado), faz o build e sobe o app de produção numa porta própria.
export async function startApp(): Promise<() => Promise<void>> {
  const testUrl = testDatabaseUrl();
  await recreateDatabase(withDatabase(testUrl, 'postgres'));
  let storage: Awaited<ReturnType<typeof prepareE2eStorage>>;
  try {
    storage = await prepareE2eStorage();
  } catch (cause) {
    throw new Error('Garage fora do ar: rode `pnpm db:up`.', { cause });
  }
  publishE2eStorage(storage);

  // Ambiente explícito: o app do e2e não herda nada do .env de desenvolvimento.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: withDatabase(testUrl, E2E_DB_NAME),
    APP_URL: E2E_ORIGIN,
    BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
    S3_ENDPOINT: storage.endpoint,
    S3_REGION: storage.region,
    S3_BUCKET: storage.bucket,
    S3_ACCESS_KEY_ID: storage.accessKeyId,
    S3_SECRET_ACCESS_KEY: storage.secretAccessKey,
    SEED_USER_EMAIL: E2E_USER.email,
    SEED_USER_PASSWORD: E2E_USER.password,
  };
  delete env.NODE_ENV;

  run('pnpm', ['run', 'db:migrate'], env);
  run('pnpm', ['run', 'db:seed'], env);
  // Nas filas do `e2e:lanes` o build já foi feito, uma vez, antes: um segundo apagaria o dist das outras.
  if (E2E_LANE === '') run('pnpm', ['run', 'build'], env);

  // Grupo próprio: o kill no fim alcança os filhos do pnpm.
  const args = ['exec', 'vite', 'preview', '--port', String(E2E_PORT), '--strictPort', '--host', 'localhost'];
  // O Vite recusa um segundo preview do mesmo projeto; as filas só leem o dist e cada uma tem a sua porta.
  if (E2E_LANE !== '') args.push('--bypass-lock');
  const server = spawn('pnpm', args, {
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  server.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  // SIGTERM no grupo e espera a saída; sem sair em 5 s, SIGKILL. A porta fica livre quando o stop resolve.
  const stop = async () => {
    const pid = server.pid;
    if (pid === undefined) return;
    const exited = new Promise<void>((resolve) => {
      if (server.exitCode !== null || server.signalCode !== null) resolve();
      else server.once('exit', () => resolve());
    });
    const signal = (name: NodeJS.Signals) => {
      try {
        process.kill(-pid, name);
      } catch {
        // já terminou
      }
    };
    signal('SIGTERM');
    const timeout = Symbol('timeout');
    const result = await Promise.race([
      exited,
      new Promise((resolve) => setTimeout(() => resolve(timeout), STOP_TIMEOUT_MS)),
    ]);
    if (result === timeout) {
      signal('SIGKILL');
      await exited;
    }
    // O líder pode sair antes dos filhos do grupo: espera o grupo inteiro sumir.
    const deadline = Date.now() + STOP_TIMEOUT_MS;
    while (Date.now() < deadline && groupAlive(pid)) {
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até o grupo sumir
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (groupAlive(pid)) signal('SIGKILL');
  };
  try {
    await waitForServer(server, () => output);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
