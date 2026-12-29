import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS, type AchievementMetric } from '@/domain/achievements';
import { addDays } from '@/domain/progress/days';
import { firstDaysKnown, wordsCurve } from '@/domain/progress/words-curve';
import { newId } from '@/shared/lib/id';
import * as schema from '../db/schema';
import { achievement, audioFile, listen, textTable, textVariant, user, word } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { readWordEvents } from '../progress/knowledge';
import { saveSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { recordWordOp } from '../words/apply';
import { checkAchievements, markAchievementsSeen } from './achievements';

// O item de número k de cada família acontece ao meio-dia do dia `START + k - 1`: o marco N é do dia `START + N - 1`.
const START = '2027-01-01';
const NOW = new Date('2031-01-01T15:00:00.000Z');
const dayOfItem = (k: number) => addDays(START, k - 1);
const at = sql.raw(`(date '${START}' + (k - 1)) + time '15:00' at time zone 'UTC'`);
const series = (from: number, to: number) => sql`generate_series(${from}::int, ${to}::int) as k`;
const HOUR_MS = 3_600_000;

async function createUser(db: Executor) {
  const id = newId();
  await db.insert(user).values({ id, name: 'eu', email: `${id}@exemplo.com` });
  await saveSettings(db, id, { timezone: 'America/Recife' });
  return id;
}

let numbers = 0;
async function createText(db: Executor, userId: string, durationMs: number | null = null) {
  const id = newId();
  numbers += 1;
  await db
    .insert(textTable)
    .values({ id, userId, number: numbers, title: 't', language: 'en', translationLanguage: 'pt-BR' });
  const audioFileId = durationMs === null ? null : newId();
  if (audioFileId !== null) {
    await db.insert(audioFile).values({
      id: audioFileId,
      userId,
      storageKey: audioFileId,
      fileName: 'a.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: 1,
      durationMs,
      peaks: [1],
      status: 'ready',
    });
  }
  const variantId = newId();
  await db.insert(textVariant).values({ id: variantId, textId: id, position: 0, audioFileId });
  return { id, variantId, audioFileId };
}

const listens = (db: Executor, userId: string, textId: string, from: number, to: number) =>
  db.execute(sql`
    insert into listen (id, user_id, text_id, phase, source, listened_at)
    select gen_random_uuid(), ${userId}, ${textId}, 'new', 'study', ${at} from ${series(from, to)}
  `);

// Itens `from..to` de cada número.
const SEEDS: Record<AchievementMetric, (db: Executor, userId: string, from: number, to: number) => Promise<unknown>> = {
  texts: async (db, userId, from, to) => {
    for (let k = from; k <= to; k += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      const text = await createText(db, userId);
      await db.execute(sql`update text set phase = 'done' where id = ${text.id}`);
      await db.execute(sql`
        insert into phase_change (id, user_id, text_id, from_phase, to_phase, self_assessment, changed_at)
        select gen_random_uuid(), ${userId}, ${text.id}, 'mastering', 'done', 80, ${at} from ${series(k, k)}
      `);
    }
  },
  listens: async (db, userId, from, to) => listens(db, userId, (await createText(db, userId)).id, from, to),
  // Cada escuta, uma hora de áudio.
  audioMs: async (db, userId, from, to) => listens(db, userId, (await createText(db, userId, HOUR_MS)).id, from, to),
  words: async (db, userId, from, to) => {
    await db.execute(sql`
      with new_words as (
        insert into word (id, user_id, language, term, status)
        select gen_random_uuid(), ${userId}, 'en', 'w' || k, 'known' from ${series(from, to)}
        returning id, term
      )
      insert into word_status_change (id, user_id, word_id, kind, from_status, to_status, source, changed_at, received_at)
      select gen_random_uuid(), ${userId}, id, 'status', 'new', 'known', 'words', ${at}, ${at}
      from new_words, lateral (select substr(term, 2)::int as k) as n
    `);
  },
  streak: (db, userId, from, to) =>
    db.execute(sql`
      insert into study_session (id, user_id, mode, started_at, ended_at, active_seconds)
      select gen_random_uuid(), ${userId}, 'cards', ${at}, ${at}, 1200 from ${series(from, to)}
    `),
  answers: async (db, userId, from, to) => {
    const text = await createText(db, userId);
    await db.execute(sql`
      insert into card_review (id, user_id, text_id, kind, rating, round, reviewed_at)
      select gen_random_uuid(), ${userId}, ${text.id}, 'reading', 3, k, ${at} from ${series(from, to)}
    `);
  },
  answerDays: (db, userId, from, to) => SEEDS.answers(db, userId, from, to),
};

// O que faz o número cair: sem os eventos, o que está gravado continua.
async function dropEverything(db: TestDb, userId: string) {
  for (const table of [
    'listen',
    'phase_change',
    'study_session',
    'card_review',
    'word_status_change',
    'word',
    'text',
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
    await db.execute(sql`delete from ${sql.identifier(table)} where user_id = ${userId}`);
  }
}

const earnedDay = (data: { earned: { key: string; day: string }[] }, key: string) =>
  data.earned.find((item) => item.key === key)?.day;

describe('carimbos no banco', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createUser(getDb());
  });
  const check = (userId = me) => checkAchievements(getDb(), userId, NOW);

  it.each(ACHIEVEMENTS)('C-05: $key, um antes, no ponto e depois; cair não tira', async ({ key, metric, target }) => {
    const need = metric === 'audioMs' ? target / HOUR_MS : target;
    const value = (count: number) => (metric === 'audioMs' ? count * HOUR_MS : count);
    // A ofensiva de agora só existe perto de hoje; o marco, não.
    const current = (count: number) => (metric === 'streak' ? 0 : value(count));

    if (need > 1) await SEEDS[metric](getDb(), me, 1, need - 1);
    const before = await check();
    expect(earnedDay(before, key)).toBeUndefined();
    expect(before.progress[metric]).toBe(current(need - 1));

    await SEEDS[metric](getDb(), me, need, need);
    expect(earnedDay(await check(), key)).toBe(dayOfItem(need));

    await dropEverything(getDb(), me);
    const after = await check();
    expect(after.progress[metric]).toBe(0);
    expect(earnedDay(after, key)).toBe(dayOfItem(need));
  });

  it('D11: o que foi estudado antes vale com o dia do marco, mesmo com mais depois', async () => {
    await SEEDS.listens(getDb(), me, 1, 130);
    expect(earnedDay(await check(), 'listens-100')).toBe(dayOfItem(100));
  });

  it('estudo livre não conta como resposta nem como dia', async () => {
    const text = await createText(getDb(), me);
    await getDb().execute(sql`
      insert into card_review (id, user_id, text_id, kind, rating, round, reviewed_at)
      select gen_random_uuid(), ${me}, ${text.id}, 'reading', 3, null, ${at} from ${series(1, 3)}
    `);
    const data = await check();
    expect(data.progress).toMatchObject({ answers: 0, answerDays: 0 });
    expect(data.earned).toEqual([]);
  });

  it('o dia é o do fuso da conta, e o relógio adiantado entra em hoje', async () => {
    const text = await createText(getDb(), me);
    // 23h30 de 09/03 em Recife.
    await getDb()
      .insert(schema.cardReview)
      .values({
        id: newId(),
        userId: me,
        textId: text.id,
        kind: 'reading',
        rating: 3,
        round: 0,
        reviewedAt: new Date('2027-03-10T02:30:00Z'),
      });
    expect(earnedDay(await check(), 'cards-1')).toBe('2027-03-09');

    const other = await createUser(getDb());
    await SEEDS.streak(getDb(), other, 1, 7);
    const early = await checkAchievements(getDb(), other, new Date(`${dayOfItem(1)}T16:00:00Z`));
    expect(early.earned).toEqual([]);
    await SEEDS.answers(getDb(), other, 5, 5);
    const clamped = await checkAchievements(getDb(), other, new Date(`${dayOfItem(1)}T16:00:00Z`));
    expect(earnedDay(clamped, 'cards-1')).toBe(dayOfItem(1));
  });

  const answered = async (textId: string, day: string, undone: boolean) => {
    const reviewedAt = new Date(`${day}T15:00:00Z`);
    await getDb()
      .insert(schema.cardReview)
      .values({
        id: newId(),
        userId: me,
        textId,
        kind: 'reading',
        rating: 3,
        round: 0,
        reviewedAt,
        undoneAt: undone ? reviewedAt : null,
      });
  };

  it('4.5 C-02: a resposta desfeita não dá o dia do carimbo', async () => {
    const text = await createText(getDb(), me);
    await answered(text.id, '2027-03-01', true);
    await answered(text.id, '2027-03-05', false);
    expect(earnedDay(await check(), 'cards-1')).toBe('2027-03-05');
  });

  it('4.5 C-02: a resposta desfeita sai da contagem, e o carimbo já gravado fica', async () => {
    const text = await createText(getDb(), me);
    await answered(text.id, '2027-03-01', false);
    await answered(text.id, '2027-03-05', true);
    expect((await check()).progress).toMatchObject({ answers: 1, answerDays: 1 });
    await getDb().update(schema.cardReview).set({ undoneAt: NOW }).where(eq(schema.cardReview.userId, me));
    const after = await check();
    expect(after.progress).toMatchObject({ answers: 0, answerDays: 0 });
    expect(earnedDay(after, 'cards-1')).toBe('2027-03-01');
  });

  it('C-05: agrupar duas conhecidas na mesma operação não alcança o marco', async () => {
    await SEEDS.words(getDb(), me, 1, 99);
    const ids = await getDb().execute<{ id: string }>(sql`select id from word where user_id = ${me} limit 1`);
    const base = ids.rows[0]?.id;
    const form = newId();
    const moment = sql`timestamptz '2028-01-01T12:00:00.000123Z'`;
    await getDb().execute(sql`
      insert into word (id, user_id, language, term, status, base_word_id)
      values (${form}, ${me}, 'en', 'forma', 'known', ${base})
    `);
    await getDb().execute(sql`
      insert into word_status_change (id, user_id, word_id, kind, from_status, to_status, base_word_id, source, changed_at, received_at)
      values
        (${newId()}, ${me}, ${form}, 'status', 'new', 'known', null, 'words', ${moment}, ${moment}),
        (${newId()}, ${me}, ${form}, 'group', 'known', 'known', ${base}, 'words', ${moment} + interval '1 ms', ${moment})
    `);
    const data = await check();
    expect(data.progress.words).toBe(99);
    expect(earnedDay(data, 'words-100')).toBeUndefined();
  });

  it('C-05: lote atrasado que atravessa dias dá o marco no primeiro dia em que a curva o mostra', async () => {
    const terms = ['a', 'b', 'c', 'x'];
    await getDb()
      .insert(word)
      .values(terms.map((term) => ({ id: newId(), userId: me, language: 'en', term, status: 'new' })));
    const mark = async (list: string[], status: 'known' | 'learning', day: string) => {
      const input = { kind: 'status', terms: list, status, language: 'en', source: 'words', userId: me } as const;
      const op = { ...input, id: newId(), at: `${day}T12:00:00.000Z` };
      expect((await recordWordOp(getDb(), me, op, NOW)).status).toBe('applied');
    };
    await mark(['x'], 'learning', '2027-01-20');
    // Chega depois, com o horário do dia 1: o X fica no dia 20 e o A, no dia 1.
    await mark(['a', 'x'], 'known', '2027-01-01');
    await mark(['b', 'c'], 'known', '2027-01-03');
    await mark(['b', 'c'], 'learning', '2027-01-05');

    const events = await readWordEvents(getDb(), me, 'America/Recife');
    expect(firstDaysKnown(events, '2027-01-31', [2, 3])).toEqual(
      new Map([
        [2, '2027-01-03'],
        [3, '2027-01-03'],
      ]),
    );
    const curve = wordsCurve(events, '2027-01-31');
    expect(curve.find((point) => point.known >= 2)?.day).toBe('2027-01-03');
  });

  it('C-06: repetir não duplica, e trocar o fuso ou o áudio não muda a data', async () => {
    const text = await createText(getDb(), me, HOUR_MS);
    // 23h de Recife: em Noronha já é o dia seguinte.
    await getDb().execute(sql`
      insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at)
      select gen_random_uuid(), ${me}, ${text.id}, ${text.variantId}, 'new', 'study',
        timestamptz '2027-03-10T02:00:00Z' + make_interval(secs => k)
      from ${series(1, 10)}
    `);
    const first = await check();
    expect(first.earned).toEqual([{ key: 'hours-10', day: '2027-03-09', seen: false }]);
    await saveSettings(getDb(), me, { timezone: 'America/Noronha' });
    await getDb()
      .update(audioFile)
      .set({ durationMs: 1 })
      .where(eq(audioFile.id, text.audioFileId ?? ''));
    expect((await check()).earned).toEqual(first.earned);
    expect(await getDb().select().from(achievement).where(eq(achievement.userId, me))).toHaveLength(1);
  });

  it('C-06: nada de outro usuário entra na conta, na leitura nem no visto', async () => {
    const other = await createUser(getDb());
    for (const metric of ['texts', 'words', 'streak', 'answers'] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await SEEDS[metric](getDb(), other, 1, 7);
    }
    const text = await createText(getDb(), other, HOUR_MS);
    await getDb()
      .insert(listen)
      .values({ id: newId(), userId: other, textId: text.id, phase: 'new', source: 'study', listenedAt: NOW });
    expect((await check(other)).earned.map((item) => item.key)).toEqual(['texts-1', 'streak-7', 'cards-1']);

    const mine = await check();
    expect(mine.earned).toEqual([]);
    expect(Object.values(mine.progress)).toEqual(Object.values(mine.progress).map(() => 0));
    expect(await markAchievementsSeen(getDb(), me, ['cards-1'])).toEqual({ status: 'ok', claimed: [] });
    expect((await check(other)).earned.every((item) => !item.seen)).toBe(true);
  });

  it('D14: cada carimbo é entregue uma vez só', async () => {
    await SEEDS.streak(getDb(), me, 1, 7);
    await SEEDS.answers(getDb(), me, 1, 1);
    await check();
    expect(await markAchievementsSeen(getDb(), me, ['cards-1'])).toEqual({ status: 'ok', claimed: ['cards-1'] });
    expect(await markAchievementsSeen(getDb(), me, ['cards-1', 'streak-7'])).toEqual({
      status: 'ok',
      claimed: ['streak-7'],
    });
    expect((await check()).earned.map((item) => item.seen)).toEqual([true, true]);
  });
});

// Os commits ficam num banco só deste teste, para não aparecer nos outros que rodam em paralelo.
const DB_NAME = `app_test_achievements_${randomUUID().replaceAll('-', '')}`;

function urlOf(database: string) {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '');
  url.pathname = `/${database}`;
  return url.toString();
}

async function asAdmin(statement: string) {
  const admin = new Pool({ connectionString: urlOf('postgres'), max: 1 });
  try {
    await admin.query(statement);
  } finally {
    await admin.end();
  }
}

describe('C-06: duas conexões conferindo ao mesmo tempo', () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema, Pool>>;

  beforeAll(async () => {
    await asAdmin(`create database ${DB_NAME}`);
    pool = new Pool({ connectionString: urlOf(DB_NAME), max: 3 });
    db = drizzle(pool, { schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder: 'src/server/db/migrations' });
  });
  afterAll(async () => {
    await pool.end();
    await asAdmin(`drop database if exists ${DB_NAME}`);
  });

  it('a segunda espera a primeira gravar, não duplica e devolve o mesmo', async () => {
    const me = await createUser(db);
    await SEEDS.streak(db, me, 1, 7);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let inserted = () => {};
    const firstInserted = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    // A primeira grava e não confirma: a segunda não vê a linha e chega à gravação dela.
    const first = db.transaction(async (tx) => {
      const data = await checkAchievements(tx, me, NOW);
      inserted();
      await held;
      return data;
    });
    await firstInserted;
    const second = db.transaction((tx) => checkAchievements(tx, me, NOW));
    await vi.waitFor(async () => {
      const { rows } = await db.execute<{ total: number }>(sql`
          select count(*)::int as total from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and query ilike 'insert into "achievement"%'
        `);
      expect(rows[0]?.total).toBe(1);
    });
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(b.earned).toEqual(a.earned);
    expect(a.earned).toEqual([{ key: 'streak-7', day: dayOfItem(7), seen: false }]);
    expect(await db.select().from(achievement).where(eq(achievement.userId, me))).toHaveLength(1);
  });
});
