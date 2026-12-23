import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { card, cardReview, user } from '../db/schema';
import { saveText } from '../texts/texts';
import { asInput, draft } from '../texts/texts.fixtures';
import { addAllCards, addCards } from './cards';
import { readReviewDeck, recordReview } from './review';

// Conexões de verdade, em banco próprio desta suíte (como em texts.concurrency.db.test.ts).
const DB_NAME = `app_test_cards_${randomUUID().replaceAll('-', '')}`;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

async function asAdmin(statement: string) {
  const admin = new Pool({ connectionString: withDatabase(process.env.TEST_DATABASE_URL ?? '', 'postgres'), max: 1 });
  try {
    await admin.query(statement);
  } finally {
    await admin.end();
  }
}

describe('cards (pedidos simultâneos)', () => {
  let pool: Pool;
  let db: Db;

  beforeAll(async () => {
    await asAdmin(`create database ${DB_NAME}`);
    pool = new Pool({ connectionString: withDatabase(process.env.TEST_DATABASE_URL ?? '', DB_NAME), max: 10 });
    db = drizzle(pool, { schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder: 'src/server/db/migrations' });
  });
  afterAll(async () => {
    await pool.end();
    await asAdmin(`drop database if exists ${DB_NAME}`);
  });

  it('C-03: duas abas adicionando a mesma frase e todas ao mesmo tempo: ninguém falha e fica um card por tipo', async () => {
    const rounds = Array.from({ length: 8 }, async () => {
      const userId = newId();
      await db.insert(user).values({ id: userId, name: 'corrida', email: `cards-${userId}@exemplo.com` });
      const saved = await saveText(db, userId, draft());
      if (saved.status !== 'saved') throw new Error('criação falhou');
      const variant = saved.text.variants[0];
      const sentenceId = variant?.sentences[0]?.id ?? '';
      const results = await Promise.all([
        addCards(db, userId, sentenceId),
        addCards(db, userId, sentenceId),
        addAllCards(db, userId, variant?.id ?? ''),
      ]);
      const rows = await db.select().from(card).where(eq(card.userId, userId));
      return { results, rows };
    });
    for (const { results, rows } of await Promise.all(rounds)) {
      expect(results.map((result) => result.status)).toEqual(['ok', 'ok', 'ok']);
      expect(rows).toHaveLength(6);
      expect(new Set(rows.map((row) => `${row.sentenceId}:${row.kind}`)).size).toBe(6);
    }
  });

  it('C-04: adicionar junto com um Salvar que apaga a frase: ou o Salvar pergunta, ou o card já não tem frase', async () => {
    const rounds = Array.from({ length: 12 }, async () => {
      const userId = newId();
      await db.insert(user).values({ id: userId, name: 'corrida', email: `cards-${userId}@exemplo.com` });
      const created = await saveText(db, userId, draft());
      if (created.status !== 'saved') throw new Error('criação falhou');
      const input = asInput(created.text);
      const [variant] = input.variants;
      const gone = variant?.sentences.shift()?.id ?? '';
      const [saved, added] = await Promise.all([saveText(db, userId, input), addCards(db, userId, gone)]);
      const rows = await db.select().from(card).where(eq(card.userId, userId));
      return { saved: saved.status, added: added.status, cards: rows.length };
    });
    // Nunca "salvou e o card sumiu sem aviso" (saved + ok).
    for (const outcome of await Promise.all(rounds)) {
      expect([
        { saved: 'cards-at-risk', added: 'ok', cards: 2 },
        { saved: 'saved', added: 'not-found', cards: 0 },
      ]).toContainEqual(outcome);
    }
  });

  it('2.1b C-04: duas respostas simultâneas do mesmo card e o mesmo envio repetido contam uma', async () => {
    const now = new Date();
    const rounds = Array.from({ length: 12 }, async () => {
      const userId = newId();
      await db.insert(user).values({ id: userId, name: 'corrida', email: `review-${userId}@exemplo.com` });
      const input = draft();
      for (const item of input.variants[0]?.sentences ?? []) item.translation = 'tradução';
      const saved = await saveText(db, userId, input);
      if (saved.status !== 'saved') throw new Error('criação falhou');
      await addCards(db, userId, saved.text.variants[0]?.sentences[0]?.id ?? '');
      const [shown] = (await readReviewDeck(db, userId, now)).cards;
      if (!shown) throw new Error('fila vazia');
      const answer = {
        id: newId(),
        userId,
        cardId: shown.cardId,
        textId: shown.textId,
        kind: shown.kind,
        rating: 3 as const,
        round: 0,
        reviewedAt: now.toISOString(),
        previousReviewAt: null,
      };
      const results = await Promise.all([
        recordReview(db, userId, answer),
        recordReview(db, userId, answer),
        recordReview(db, userId, { ...answer, id: newId(), rating: 4 }),
      ]);
      const rows = await db.select().from(cardReview).where(eq(cardReview.userId, userId));
      const [stored] = await db.select().from(card).where(eq(card.id, shown.cardId));
      return { results, rows: rows.length, reps: stored?.reps };
    });
    for (const outcome of await Promise.all(rounds)) {
      expect(outcome).toEqual({
        results: [{ status: 'recorded' }, { status: 'recorded' }, { status: 'recorded' }],
        rows: 1,
        reps: 1,
      });
    }
  });
});
