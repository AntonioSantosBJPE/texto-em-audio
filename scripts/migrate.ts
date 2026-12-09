import { existsSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL: faltando (veja .env.example)');

const pool = new Pool({ connectionString: url });
await migrate(drizzle(pool), { migrationsFolder: 'src/server/db/migrations' });
await pool.end();
process.stdout.write('migrações aplicadas\n');
