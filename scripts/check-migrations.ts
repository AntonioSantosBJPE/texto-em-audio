import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const MIGRATIONS = resolve('src/server/db/migrations');
const SCHEMA = resolve('src/server/db/schema/index.ts');

function drizzleKit(args: string[]) {
  const result = spawnSync('pnpm', ['exec', 'drizzle-kit', ...args], {
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  return { ok: result.status === 0, report: `${result.stdout}${result.stderr}`.trimEnd() };
}

// Geração numa cópia temporária: se algo novo aparecer, o schema está à frente das migrações.
// Não toca em src/server/db/migrations nem no banco.
function schemaProblem(): string | undefined {
  const tmp = mkdtempSync(join(tmpdir(), 'check-migrations-'));
  try {
    const out = join(tmp, 'migrations');
    cpSync(MIGRATIONS, out, { recursive: true });
    const before = new Set(readdirSync(out));
    const config = join(tmp, 'drizzle.config.mjs');
    // drizzle-kit antepõe './' ao `out`, então ele precisa ser relativo ao cwd.
    const options = { dialect: 'postgresql', schema: SCHEMA, out: relative(process.cwd(), out), casing: 'snake_case' };
    writeFileSync(config, `export default ${JSON.stringify(options)};\n`);
    const generate = drizzleKit(['generate', '--config', config]);
    const added = readdirSync(out).filter((name) => !before.has(name));
    // O drizzle-kit sai com 0 mesmo quando falha: só vale um resultado que ele reconhece.
    if (!generate.ok || (added.length === 0 && !generate.report.includes('No schema changes'))) {
      return `src/server/db/schema: drizzle-kit generate falhou.\n${generate.report}`;
    }
    if (added.length > 0) {
      return 'src/server/db/schema: o schema tem mudanças sem migração. Rode `pnpm db:generate` e inclua a migração no commit.';
    }
    return undefined;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Colisões entre migrações (só lê o diretório de migrações).
const check = drizzleKit(['check']);
const problem = check.ok ? schemaProblem() : `src/server/db/migrations: drizzle-kit check falhou.\n${check.report}`;
if (problem !== undefined) {
  process.stderr.write(`${problem}\n`);
  process.exitCode = 1;
}
