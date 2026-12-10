import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseSearchTerm } from '@/domain/text-search';
import { newId } from '@/shared/lib/id';
import * as schema from '../db/schema';
import { searchQuery } from './texts';

// Banco próprio: o teste troca a configuração do planejador e tira um índice, o que travaria as outras suítes.
const DB_NAME = `app_test_search_plan_${randomUUID().replaceAll('-', '')}`;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

describe('C-04: plano da busca', () => {
  let pool: Pool;

  beforeAll(async () => {
    const base = process.env.TEST_DATABASE_URL ?? '';
    const admin = new Pool({ connectionString: withDatabase(base, 'postgres'), max: 1 });
    try {
      await admin.query(`create database ${DB_NAME}`);
    } finally {
      await admin.end();
    }
    pool = new Pool({ connectionString: withDatabase(base, DB_NAME), max: 1 });
    await migrate(drizzle(pool, { schema, casing: 'snake_case' }), { migrationsFolder: 'src/server/db/migrations' });
  });
  afterAll(async () => {
    await pool.end();
    const admin = new Pool({ connectionString: withDatabase(process.env.TEST_DATABASE_URL ?? '', 'postgres'), max: 1 });
    try {
      // Sem `with (force)`: `pool.end()` volta antes de as conexões fecharem, e o force as derrubaria (57P01) fora de qualquer teste.
      // O drop comum já espera até 5 s por elas.
      await admin.query(`drop database if exists ${DB_NAME}`);
    } finally {
      await admin.end();
    }
  });

  it('a consulta consegue usar o índice de título e o de frase', async () => {
    const userId = newId();
    await pool.query(`insert into "user" (id, name, email) values ($1, 'plano', $2)`, [
      userId,
      `${userId}@exemplo.com`,
    ]);
    await pool.query(
      `insert into "text" (id, user_id, number, title, language, translation_language)
       select gen_random_uuid(), $1, n, 'Texto ' || n, 'en', 'pt-BR' from generate_series(1, 50) n`,
      [userId],
    );
    await pool.query(
      `insert into text_variant (id, text_id, label, position) select gen_random_uuid(), id, '', 0 from "text"`,
    );
    await pool.query(
      `insert into sentence (id, variant_id, position, original) select gen_random_uuid(), id, 0, 'Frase ' from text_variant`,
    );
    await pool.query('analyze');
    // Com poucas linhas varrer a tabela, ou usar o índice por usuário, é mais barato. Desligar as varreduras e tirar o
    // índice por usuário mostra o que o planejador consegue usar para cada predicado do termo.
    await pool.query('alter table "text" drop constraint text_user_id_number_unique');
    await pool.query('set enable_seqscan = off');
    // Varredura inteira pelo índice da chave também não vale: só sobra o bitmap, que é o que o GIN usa.
    await pool.query('set enable_indexscan = off');

    const query = searchQuery(userId, parseSearchTerm('plano'));
    if (query === null) throw new Error('consulta ausente');
    const db = drizzle(pool, { schema, casing: 'snake_case' });
    const plan = await db.execute<{ 'QUERY PLAN': string }>(sql`explain ${query}`);
    const text = plan.rows.map((row) => row['QUERY PLAN']).join('\n');
    expect(text).toContain('text_title_search_trgm_idx');
    expect(text).toContain('sentence_original_search_trgm_idx');
  });
});
