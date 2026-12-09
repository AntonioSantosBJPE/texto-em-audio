import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const output = 'src/server/db/schema/auth.ts';

execFileSync(
  'pnpm',
  ['exec', 'auth', 'generate', '--config', 'scripts/auth-schema.config.ts', '--output', output, '-y'],
  { stdio: 'inherit' },
);

// Ajustes à convenção do projeto (arquitetura §2): id sempre vindo do app, timestamptz, snake_case.
const fixed = readFileSync(output, 'utf8')
  .replace(/\s*\.default\(sql`pg_catalog\.gen_random_uuid\(\)`\)/g, '')
  .replace(/import \{ relations, sql \}/, 'import { relations }')
  .replace(/timestamp\("([a-z_]+)"\)/g, 'timestamp("$1", { withTimezone: true })')
  .replace(/_userId_idx/g, '_user_id_idx');
writeFileSync(output, fixed);
execFileSync('pnpm', ['exec', 'biome', 'check', '--write', output], { stdio: 'inherit' });
