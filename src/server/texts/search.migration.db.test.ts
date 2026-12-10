import { randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import * as schema from '../db/schema';
import { searchTexts } from './texts';

// C-03 de verdade: banco próprio, migrações até a anterior à da busca, dados gravados nesse estado e só então a
// migração nova. As colunas geradas precisam nascer preenchidas para o texto antigo.
const DB_NAME = `app_test_search_migration_${randomUUID().replaceAll('-', '')}`;
const MIGRATIONS = 'src/server/db/migrations';
const SEARCH_MIGRATION_INDEX = 3;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

describe('C-03: texto anterior à migração da busca', () => {
  let pool: Pool;
  let folder: string;

  beforeAll(async () => {
    const base = process.env.TEST_DATABASE_URL ?? '';
    const admin = new Pool({ connectionString: withDatabase(base, 'postgres'), max: 1 });
    try {
      await admin.query(`create database ${DB_NAME}`);
    } finally {
      await admin.end();
    }
    pool = new Pool({ connectionString: withDatabase(base, DB_NAME), max: 2 });
    folder = mkdtempSync(join(tmpdir(), 'search-migration-'));
    mkdirSync(join(folder, 'meta'));
    const journal = JSON.parse(readFileSync(`${MIGRATIONS}/meta/_journal.json`, 'utf8')) as {
      entries: { tag: string }[];
    };
    const before = journal.entries.slice(0, SEARCH_MIGRATION_INDEX);
    writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: before }));
    for (const entry of before) cpSync(`${MIGRATIONS}/${entry.tag}.sql`, join(folder, `${entry.tag}.sql`));
  });
  afterAll(async () => {
    await pool.end();
    rmSync(folder, { recursive: true, force: true });
    const admin = new Pool({ connectionString: withDatabase(process.env.TEST_DATABASE_URL ?? '', 'postgres'), max: 1 });
    try {
      // Sem `with (force)`: `pool.end()` volta antes de as conexões fecharem, e o force as derrubaria (57P01) fora de qualquer teste.
      // O drop comum já espera até 5 s por elas.
      await admin.query(`drop database if exists ${DB_NAME}`);
    } finally {
      await admin.end();
    }
  });

  it('o texto gravado antes da migração é achado depois dela, com acento e sem', async () => {
    await migrate(drizzle(pool), { migrationsFolder: folder });
    const before = await pool.query(
      "select count(*)::int as n from information_schema.columns where table_name = 'text' and column_name in ('archived_at', 'title_search')",
    );
    expect(before.rows[0]?.n).toBe(0);

    const userId = newId();
    const textId = newId();
    const variantId = newId();
    await pool.query(`insert into "user" (id, name, email) values ($1, 'antigo', $2)`, [
      userId,
      `${userId}@exemplo.com`,
    ]);
    await pool.query(
      `insert into "text" (id, user_id, number, title, language, translation_language) values ($1, $2, 1, 'Café da Manhã', 'en', 'pt-BR')`,
      [textId, userId],
    );
    await pool.query(`insert into text_variant (id, text_id, label, position) values ($1, $2, '', 0)`, [
      variantId,
      textId,
    ]);
    await pool.query(
      `insert into sentence (id, variant_id, position, original) values ($1, $2, 0, 'It’s a  “Quiet” Évening.')`,
      [newId(), variantId],
    );

    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS });

    const db = drizzle(pool, { schema, casing: 'snake_case' });
    expect(await searchTexts(db, userId, 'cafe da manha')).toEqual([textId]);
    expect(await searchTexts(db, userId, "it's a")).toEqual([textId]);
    expect(await searchTexts(db, userId, '"quiet" evening')).toEqual([textId]);
    expect(await searchTexts(db, userId, '#1')).toEqual([textId]);
    const archived = await pool.query('select archived_at from "text" where id = $1', [textId]);
    expect(archived.rows[0]?.archived_at).toBeNull();
  });
});
