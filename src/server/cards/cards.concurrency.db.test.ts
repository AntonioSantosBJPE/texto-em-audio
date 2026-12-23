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

  async function freshUser() {
    const userId = newId();
    await db.insert(user).values({ id: userId, name: 'corrida', email: `cards-${userId}@exemplo.com` });
    return userId;
  }

  async function waiting() {
    const result = await pool.query(
      `select count(*)::int as total from pg_locks
        where locktype = 'advisory' and not granted
          and database = (select oid from pg_database where datname = current_database())`,
    );
    return result.rows[0].total as number;
  }

  // Ordem forçada, sem depender de sorte: uma transação à parte segura a trava do usuário e cada chamada só parte quando a
  // anterior já está esperando por ela. Solta a trava, elas rodam na ordem da fila. Sem `lockUser`, a chamada passaria
  // direto e a fila não se formaria.
  async function inQueue<T>(userId: string, calls: (() => Promise<T>)[]): Promise<T[]> {
    const holder = await pool.connect();
    const started: Promise<T>[] = [];
    let released = false;
    try {
      await holder.query('begin');
      await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`text-save:${userId}`]);
      for (const [index, call] of calls.entries()) {
        started.push(call());
        const deadline = Date.now() + 2000;
        // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até a chamada entrar na fila
        while ((await waiting()) <= index && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(await waiting()).toBe(index + 1);
      }
      await holder.query('commit');
      released = true;
      return await Promise.all(started);
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
      await Promise.allSettled(started);
    }
  }

  it('C-03: duas abas adicionando a mesma frase e todas na mesma fila: ninguém falha e fica um card por tipo', async () => {
    const userId = await freshUser();
    const saved = await saveText(db, userId, draft());
    if (saved.status !== 'saved') throw new Error('criação falhou');
    const variant = saved.text.variants[0];
    const sentenceId = variant?.sentences[0]?.id ?? '';
    const results = await inQueue<{ status: string }>(userId, [
      () => addCards(db, userId, sentenceId),
      () => addCards(db, userId, sentenceId),
      () => addAllCards(db, userId, variant?.id ?? ''),
    ]);
    expect(results.map((result) => result.status)).toEqual(['ok', 'ok', 'ok']);
    const rows = await db.select().from(card).where(eq(card.userId, userId));
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((row) => `${row.sentenceId}:${row.kind}`)).size).toBe(6);
  });

  // Texto salvo e o envio que apaga a primeira frase dele.
  async function removingFirstSentence(userId: string) {
    const created = await saveText(db, userId, draft());
    if (created.status !== 'saved') throw new Error('criação falhou');
    const input = asInput(created.text);
    const [variant] = input.variants;
    const gone = variant?.sentences.shift()?.id ?? '';
    return { input, gone };
  }

  const cardsOf = async (userId: string) => (await db.select().from(card).where(eq(card.userId, userId))).length;

  it('C-04: o card entra na fila antes do Salvar que apaga a frase: o Salvar pergunta e o card fica', async () => {
    const userId = await freshUser();
    const { input, gone } = await removingFirstSentence(userId);
    const [added, saved] = await inQueue<{ status: string }>(userId, [
      () => addCards(db, userId, gone),
      () => saveText(db, userId, input),
    ]);
    expect([added?.status, saved?.status, await cardsOf(userId)]).toEqual(['ok', 'cards-at-risk', 2]);
  });

  it('C-04: o Salvar que apaga a frase entra antes do card: o card já não tem frase', async () => {
    const userId = await freshUser();
    const { input, gone } = await removingFirstSentence(userId);
    const [saved, added] = await inQueue<{ status: string }>(userId, [
      () => saveText(db, userId, input),
      () => addCards(db, userId, gone),
    ]);
    expect([saved?.status, added?.status, await cardsOf(userId)]).toEqual(['saved', 'not-found', 0]);
  });

  it('2.1b C-04: duas respostas simultâneas do mesmo card e o mesmo envio repetido contam uma', async () => {
    const userId = await freshUser();
    const now = new Date();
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
    const results = await inQueue<{ status: string }>(userId, [
      () => recordReview(db, userId, answer),
      () => recordReview(db, userId, answer),
      () => recordReview(db, userId, { ...answer, id: newId(), rating: 4 }),
    ]);
    expect(results.map((result) => result.status)).toEqual(['recorded', 'recorded', 'discarded']);
    const rows = await db.select().from(cardReview).where(eq(cardReview.userId, userId));
    const [stored] = await db.select().from(card).where(eq(card.id, shown.cardId));
    expect([rows.length, stored?.reps]).toEqual([1, 1]);
  });
});
