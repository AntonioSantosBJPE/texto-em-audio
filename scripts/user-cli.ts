import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

export const out = (text: string) => process.stdout.write(`${text}\n`);

export function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

export function parseArgs(argv: string[], names: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    const name = arg.startsWith('--') ? arg.slice(2) : undefined;
    if (name === undefined || !names.includes(name)) fail(`Argumento desconhecido: ${arg}`);
    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) fail(`--${name} precisa de um valor.`);
    values[name] = value;
  }
  return values;
}

// Sem TTY (teste, pipe): a senha é a primeira linha do stdin. Com TTY: sem eco.
export async function readPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const lines = createInterface({ input: process.stdin });
    for await (const line of lines) {
      lines.close();
      return line;
    }
    return '';
  }
  process.stdout.write(prompt);
  return new Promise((resolve) => {
    let password = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(password);
          return;
        }
        if (char === '\u007f' || char === '\b') password = password.slice(0, -1);
        else password += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

// Carrega o ambiente e monta o Better Auth sem o plugin de cookies (que só faz sentido dentro de uma requisição).
export async function openAuth() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const { createAuth } = await import('../src/server/auth/create-auth');
  const { pool, db } = await import('../src/server/db/client');
  const { env } = await import('../src/server/env');
  const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, appUrl: env.APP_URL, secureCookies: true });
  return { auth, db, env, close: () => pool.end() };
}
