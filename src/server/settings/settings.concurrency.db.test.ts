import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/domain/settings';
import { newId } from '@/shared/lib/id';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { dailyGoalChange, user } from '../db/schema';
import { readSettings, saveSettings } from './settings';

// Conexões de verdade (a transação do `useTestDb` usa uma só e não enfileira nada): prova o FOR UPDATE.
// Os commits ficam num banco só desta suíte, criado e apagado aqui, para não aparecer nos outros testes em paralelo.
const DB_NAME = `app_test_settings_${randomUUID().replaceAll('-', '')}`;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

describe('ajustes (gravações simultâneas)', () => {
  let pool: Pool;
  let db: Db;

  beforeAll(async () => {
    const base = process.env.TEST_DATABASE_URL ?? '';
    const admin = new Pool({ connectionString: withDatabase(base, 'postgres'), max: 1 });
    try {
      await admin.query(`create database ${DB_NAME}`);
    } finally {
      await admin.end();
    }
    pool = new Pool({ connectionString: withDatabase(base, DB_NAME), max: 8 });
    db = drizzle(pool, { schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder: 'src/server/db/migrations' });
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

  async function freshUser() {
    const id = newId();
    await db.insert(user).values({ id, name: 'corrida', email: `corrida-${id}@exemplo.com` });
    return id;
  }
  const goalChanges = (id: string) =>
    db
      .select({ from: dailyGoalChange.fromMinutes, to: dailyGoalChange.toMinutes })
      .from(dailyGoalChange)
      .where(eq(dailyGoalChange.userId, id));

  // A janela da corrida é curta: repete com várias contas ao mesmo tempo para ela aparecer sem a trava.
  const ROUNDS = 25;
  const rounds = <T>(run: (id: string) => Promise<T>, withRow: boolean) =>
    Promise.all(
      Array.from({ length: ROUNDS }, async () => {
        const id = await freshUser();
        if (withRow) await saveSettings(db, id, { defaultTextLanguage: 'de' });
        return { id, result: await run(id) };
      }),
    );

  const eachAccount = async <T>(all: T[], check: (item: T) => Promise<void>) => {
    await Promise.all(all.map(check));
  };

  it('as duas primeiras gravações (sem linha) não perdem campo', async () => {
    const all = await rounds(async (id) => {
      await Promise.all([
        saveSettings(db, id, { defaultTextLanguage: 'es' }),
        saveSettings(db, id, { dailyGoalMinutes: 45 }),
      ]);
    }, false);
    await eachAccount(all, async ({ id }) => {
      expect(await readSettings(db, id)).toEqual({
        ...DEFAULT_SETTINGS,
        defaultTextLanguage: 'es',
        dailyGoalMinutes: 45,
      });
    });
  });

  it('idiomas que só colidem juntos: uma passa e a outra é recusada, nunca duas iguais', async () => {
    const all = await rounds(
      (id) =>
        Promise.allSettled([
          saveSettings(db, id, { defaultTextLanguage: 'es' }),
          saveSettings(db, id, { defaultTranslationLanguage: 'es' }),
        ]),
      true,
    );
    await eachAccount(all, async ({ id, result }) => {
      expect(result.map((o) => o.status)).toEqual(['fulfilled', 'fulfilled']);
      expect(result.map((o) => (o.status === 'fulfilled' ? o.value.status : o.status)).sort()).toEqual([
        'languages-conflict',
        'saved',
      ]);
      const saved = await readSettings(db, id);
      expect(saved.defaultTextLanguage).not.toBe(saved.defaultTranslationLanguage);
    });
  });

  it('2.1c D9: duas abas desligando um tipo cada deixam um ligado, e nenhuma falha', async () => {
    const all = await rounds(
      (id) =>
        Promise.allSettled([
          saveSettings(db, id, { listeningCards: false }),
          saveSettings(db, id, { readingCards: false }),
        ]),
      true,
    );
    await eachAccount(all, async ({ id, result }) => {
      expect(result.map((o) => (o.status === 'fulfilled' ? o.value.status : o.status))).toEqual(['saved', 'saved']);
      const { listeningCards, readingCards } = await readSettings(db, id);
      expect([listeningCards, readingCards].filter(Boolean)).toHaveLength(1);
    });
  });

  it('a mesma mudança de meta em paralelo gera um só registro', async () => {
    const all = await rounds(
      (id) => Promise.all([1, 2, 3, 4].map(() => saveSettings(db, id, { dailyGoalMinutes: 30 }))),
      true,
    );
    await eachAccount(all, async ({ id }) => expect(await goalChanges(id)).toEqual([{ from: 20, to: 30 }]));
  });

  it('metas diferentes em paralelo geram uma cadeia sem buraco', async () => {
    const all = await rounds(
      (id) => Promise.all([30, 40, 50].map((minutes) => saveSettings(db, id, { dailyGoalMinutes: minutes }))),
      true,
    );
    await eachAccount(all, async ({ id }) => {
      const chain = await goalChanges(id);
      expect(chain).toHaveLength(3);
      // Sem a trava, dois registros partiriam do mesmo valor: seguir from→to tem de passar por todos, até a meta final.
      const byFrom = new Map(chain.map((change) => [change.from, change.to]));
      expect(byFrom.size).toBe(3);
      const walk: number[] = [20];
      while (byFrom.has(walk.at(-1) ?? 0)) walk.push(byFrom.get(walk.at(-1) ?? 0) ?? 0);
      expect(walk).toHaveLength(4);
      expect(walk.at(-1)).toBe((await readSettings(db, id)).dailyGoalMinutes);
    });
  });
});
