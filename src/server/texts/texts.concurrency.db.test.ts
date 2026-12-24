import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { sentence, tag, textTable, user } from '../db/schema';
import { recordListen } from '../study/listen';
import { changePhase } from '../study/phase-change';
import { recordStudySession } from '../study/study-session';
import { lockUser } from './lock';
import { deleteText, listUserTags, readText, saveText } from './texts';
import { asInput, draft } from './texts.fixtures';

// Conexões de verdade (a transação do `useTestDb` usa uma só e não enfileira nada): prova a trava do usuário e da
// linha do texto. Banco próprio desta suíte, criado e apagado aqui, como em settings.concurrency.db.test.ts.
const DB_NAME = `app_test_texts_${randomUUID().replaceAll('-', '')}`;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

describe('textos (gravações simultâneas)', () => {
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
    pool = new Pool({ connectionString: withDatabase(base, DB_NAME), max: 10 });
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

  // A janela da corrida é curta: repete com várias contas ao mesmo tempo.
  const ROUNDS = 12;
  const rounds = <T>(run: (userId: string) => Promise<T>) =>
    Promise.all(Array.from({ length: ROUNDS }, async () => run(await freshUser())));

  it('C-07: criações simultâneas do mesmo usuário recebem números diferentes e seguidos', async () => {
    const all = await rounds(async (userId) => {
      const results = await Promise.all(Array.from({ length: 4 }, () => saveText(db, userId, draft())));
      return results.map((result) => (result.status === 'saved' ? result.text.number : -1)).sort();
    });
    for (const numbers of all) expect(numbers).toEqual([1, 2, 3, 4]);
  });

  it('C-07: a mesma criação enviada duas vezes ao mesmo tempo gera um texto só', async () => {
    const all = await rounds(async (userId) => {
      const input = draft({ tags: ['igual'] });
      const results = await Promise.all([saveText(db, userId, input), saveText(db, userId, input)]);
      const texts = await db.select().from(textTable).where(eq(textTable.userId, userId));
      const sentences = await db.select({ id: sentence.id }).from(sentence);
      return { results, texts, sentences: sentences.length };
    });
    for (const { results, texts } of all) {
      expect(results.map((result) => result.status)).toEqual(['saved', 'saved']);
      expect(texts).toHaveLength(1);
      expect(texts[0]).toMatchObject({ number: 1, revision: 1 });
    }
  });

  it('C-08: dois salvamentos da mesma versão: um grava, o outro é recusado', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft());
      if (first.status !== 'saved') throw new Error('criação falhou');
      const results = await Promise.all([
        saveText(db, userId, asInput(first.text, { title: 'A' })),
        saveText(db, userId, asInput(first.text, { title: 'B' })),
      ]);
      const stored = await readText(db, userId, first.text.id);
      return { results, stored };
    });
    for (const { results, stored } of all) {
      expect(results.map((result) => result.status).sort()).toEqual(['conflict', 'saved']);
      const winner = results.find((result) => result.status === 'saved');
      expect(winner?.status === 'saved' ? winner.text.title : undefined).toBe(stored?.title);
      expect(stored?.revision).toBe(2);
    }
  });

  it('C-10: tirar a tag de um texto enquanto outro a usa não perde o vínculo do outro', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft({ tags: ['partilhada'] }));
      if (first.status !== 'saved') throw new Error('criação falhou');
      const [removed, added] = await Promise.all([
        saveText(db, userId, asInput(first.text, { tags: [] })),
        saveText(db, userId, draft({ tags: ['partilhada'] })),
      ]);
      const second = added.status === 'saved' ? await readText(db, userId, added.text.id) : null;
      const tagRows = await db.select().from(tag).where(eq(tag.userId, userId));
      return { removed, added, second, tags: await listUserTags(db, userId), tagRows: tagRows.length };
    });
    for (const { removed, added, second, tags, tagRows } of all) {
      expect(tagRows).toBe(1);
      expect([removed.status, added.status]).toEqual(['saved', 'saved']);
      expect(second?.tags).toEqual(['partilhada']);
      expect(tags).toEqual(['partilhada']);
    }
  });

  it('C-06: apagar junto com salvar o mesmo texto não deixa sobra', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft({ tags: ['solta'] }));
      if (first.status !== 'saved') throw new Error('criação falhou');
      const [saved] = await Promise.all([
        saveText(db, userId, asInput(first.text, { title: 'Novo', tags: ['solta', 'nova'] })),
        deleteText(db, userId, first.text.id),
      ]);
      const remaining = await readText(db, userId, first.text.id);
      const variants = await db
        .select({ id: schema.textVariant.id })
        .from(schema.textVariant)
        .where(eq(schema.textVariant.textId, first.text.id));
      const links = await db.select().from(schema.textTag).where(eq(schema.textTag.textId, first.text.id));
      return { saved, remaining, variants: variants.length, links: links.length, tags: await listUserTags(db, userId) };
    });
    for (const { saved, remaining, variants, links, tags } of all) {
      // Salvou e apagou depois (nada sobra), ou apagou e o salvamento viu "não encontrado".
      expect(['saved', 'not-found']).toContain(saved.status);
      expect(remaining).toBeNull();
      expect(variants).toBe(0);
      expect(links).toBe(0);
      expect(tags).toEqual([]);
    }
  });
  // Ordem forçada, sem depender de sorte: uma transação à parte segura a trava do usuário, e só soltamos quando as duas
  // operações já estão esperando por ela (pg_locks). Sem `lockUser` em `deleteText`, o apagar passaria direto e só uma
  // operação estaria na fila.
  it('C-06: apagar o único texto com a tag enquanto outro salva com a mesma tag respeita a trava do usuário', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft({ tags: ['solta'] }));
    if (first.status !== 'saved') throw new Error('criação falhou');
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`text-save:${userId}`]);
      const removing = deleteText(db, userId, first.text.id);
      const saving = saveText(db, userId, draft({ title: 'Outro', tags: ['solta'] }));
      const waiting = async () => {
        const result = await pool.query(
          `select count(*)::int as total from pg_locks
            where locktype = 'advisory' and not granted
              and database = (select oid from pg_database where datname = current_database())`,
        );
        return result.rows[0].total as number;
      };
      const deadline = Date.now() + 5000;
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até as duas operações entrarem na fila
      while ((await waiting()) < 2 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(await waiting()).toBe(2);
      await holder.query('commit');
      released = true;
      const [, saved] = await Promise.all([removing, saving]);
      expect(saved.status).toBe('saved');
      const links = await db
        .select({ name: tag.name })
        .from(schema.textTag)
        .innerJoin(tag, eq(tag.id, schema.textTag.tagId))
        .where(eq(tag.userId, userId));
      expect(links.map((row) => row.name)).toEqual(['solta']);
      expect(await listUserTags(db, userId)).toEqual(['solta']);
      expect(await readText(db, userId, first.text.id)).toBeNull();
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  });

  it('C-15: escuta e apagar ao mesmo tempo: ou o texto some sem escuta, ou fica com ela e o apagar é recusado; nunca erro nem texto sem escuta que sumiu pela metade', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft());
      if (first.status !== 'saved') throw new Error('criação falhou');
      const variantId = first.text.variants[0]?.id ?? '';
      const [deleted] = await Promise.all([
        deleteText(db, userId, first.text.id),
        recordListen(db, userId, {
          id: newId(),
          userId,
          textId: first.text.id,
          variantId,
          listenedAt: new Date(Date.now() - 1000),
        }),
      ]);
      const stored = await readText(db, userId, first.text.id);
      const heard = await db.select().from(schema.listen).where(eq(schema.listen.userId, userId));
      return { deleted, stored, heard };
    });
    for (const { deleted, stored, heard } of all) {
      if (deleted.status === 'has_history') {
        expect(stored).not.toBeNull();
        expect(heard).toHaveLength(1);
      } else {
        // Apagou primeiro: a escuta chegou a um texto que já não existe e foi descartada.
        expect(stored).toBeNull();
        expect(heard).toHaveLength(0);
      }
    }
  });

  // Ordem forçada: uma transação à parte insere a escuta sem commit. A conferência de `deleteText` não a enxerga, mas o
  // `DELETE` do texto espera a linha (a escuta segura a chave do texto). Só soltamos quando o banco mostra o apagar
  // esperando; depois do commit, a chave estrangeira recusa e o resultado tem de ser `has_history`, com tudo no lugar.
  it('C-15: escuta ainda sem commit quando o apagar confere: o banco recusa e o resultado é has_history', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft());
    if (first.status !== 'saved') throw new Error('criação falhou');
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query(
        `insert into listen (id, user_id, text_id, variant_id, phase, source, listened_at, received_at)
         select $1::uuid, t.user_id, t.id, null, t.phase, 'study', now() - interval '1 second', now()
           from text t where t.id = $2::uuid`,
        [newId(), first.text.id],
      );
      const removing = deleteText(db, userId, first.text.id);
      const blocked = async () => {
        const result = await pool.query(
          `select count(*)::int as total from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock' and query ilike 'delete from "text"%'`,
        );
        return result.rows[0].total as number;
      };
      const deadline = Date.now() + 5000;
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até o DELETE entrar na espera
      while ((await blocked()) < 1 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(await blocked()).toBe(1);
      await holder.query('commit');
      released = true;
      expect(await removing).toEqual({ status: 'has_history' });
      expect(await readText(db, userId, first.text.id)).not.toBeNull();
      const heard = await db.select().from(schema.listen).where(eq(schema.listen.userId, userId));
      expect(heard).toHaveLength(1);
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  });
  // Ordem forçada com o código real dos dois lados: uma transação à parte trava a linha da tag, e quem a apaga para
  // depois de já ter removido o texto (ou a variante), antes do commit. A escuta chega nessa janela.
  const lockWaiters = async () => {
    const result = await pool.query(
      `select count(*)::int as total from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    );
    return result.rows[0].total as number;
  };
  async function until(total: number) {
    const deadline = Date.now() + 5000;
    // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até as operações entrarem na espera
    while ((await lockWaiters()) < total && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(await lockWaiters()).toBe(total);
  }
  async function listenWhile<T>(userId: string, textId: string, variantId: string, write: () => Promise<T>) {
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query('select 1 from tag where user_id = $1 for update', [userId]);
      const writing = write();
      await until(1);
      const hearing = recordListen(db, userId, {
        id: newId(),
        userId,
        textId,
        variantId,
        listenedAt: new Date(Date.now() - 1000),
      });
      // Falha aqui é da asserção, não uma rejeição solta.
      hearing.catch(() => {});
      await until(2);
      await holder.query('commit');
      released = true;
      const [written, heard] = await Promise.all([writing, hearing]);
      const rows = await db.select().from(schema.listen).where(eq(schema.listen.userId, userId));
      return { written, heard, rows };
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  }

  it('C-15: escuta que chega com o apagar já feito e sem commit espera e é descartada, sem erro', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft({ tags: ['solta'] }));
    if (first.status !== 'saved') throw new Error('criação falhou');
    const { id, variants } = first.text;
    const { written, heard, rows } = await listenWhile(userId, id, variants[0]?.id ?? '', () =>
      deleteText(db, userId, id),
    );
    expect(written).toEqual({ status: 'ok' });
    expect(heard).toEqual({ status: 'recorded' });
    expect(rows).toEqual([]);
  });

  it('escuta de uma variante que está sendo removida ao salvar conta no texto, sem a variante', async () => {
    const userId = await freshUser();
    const [only] = draft().variants;
    if (!only) throw new Error('rascunho sem variante');
    const other = {
      ...only,
      id: newId(),
      label: 'Outra',
      sentences: only.sentences.map((s) => ({ ...s, id: newId() })),
    };
    const first = await saveText(db, userId, draft({ tags: ['solta'], variants: [only, other] }));
    if (first.status !== 'saved') throw new Error('criação falhou');
    const [kept, leaving] = first.text.variants;
    if (!kept || !leaving) throw new Error('faltou variante');
    const { written, heard, rows } = await listenWhile(userId, first.text.id, leaving.id, () =>
      saveText(db, userId, asInput(first.text, { tags: [], variants: [kept] })),
    );
    expect(written.status).toBe('saved');
    expect(heard).toEqual({ status: 'recorded' });
    expect(rows).toMatchObject([{ textId: first.text.id, variantId: null }]);
  });

  const move = (userId: string, textId: string, overrides: Partial<Parameters<typeof changePhase>[2]> = {}) =>
    changePhase(db, userId, {
      id: newId(),
      textId,
      fromPhase: 'new',
      toPhase: 'unraveling',
      selfAssessment: null,
      changedAt: new Date(Date.now() - 1000),
      ...overrides,
    });

  it('C-02: duas abas mudam a fase do mesmo ponto ao mesmo tempo: uma grava, a outra recebe conflito com a fase atual', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft());
      if (first.status !== 'saved') throw new Error('criação falhou');
      const results = await Promise.all([
        move(userId, first.text.id),
        move(userId, first.text.id, { toPhase: 'practicing', selfAssessment: 80 }),
      ]);
      const rows = await db.select().from(schema.phaseChange).where(eq(schema.phaseChange.userId, userId));
      const [stored] = await db.select().from(textTable).where(eq(textTable.id, first.text.id));
      return { results, rows, phase: stored?.phase };
    });
    for (const { results, rows, phase } of all) {
      expect(results.map((result) => result.status).sort()).toEqual(['conflict', 'recorded']);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.toPhase).toBe(phase);
      const conflict = results.find((result) => result.status === 'conflict');
      expect(conflict).toEqual({ status: 'conflict', currentPhase: phase });
    }
  });

  it('C-03: mudar de fase e apagar ao mesmo tempo: o texto some sem mudança, ou fica com ela e o apagar é recusado', async () => {
    const all = await rounds(async (userId) => {
      const first = await saveText(db, userId, draft());
      if (first.status !== 'saved') throw new Error('criação falhou');
      const [deleted, moved] = await Promise.all([deleteText(db, userId, first.text.id), move(userId, first.text.id)]);
      const stored = await readText(db, userId, first.text.id);
      const rows = await db.select().from(schema.phaseChange).where(eq(schema.phaseChange.userId, userId));
      return { deleted, moved, stored, rows };
    });
    for (const { deleted, moved, stored, rows } of all) {
      if (deleted.status === 'has_history') {
        expect(moved).toEqual({ status: 'recorded' });
        expect(stored).not.toBeNull();
        expect(rows).toHaveLength(1);
      } else {
        expect(deleted).toEqual({ status: 'ok' });
        expect(moved).toEqual({ status: 'not-found' });
        expect(stored).toBeNull();
        expect(rows).toHaveLength(0);
      }
    }
  });

  // Mudança ainda sem commit quando o apagar confere: a conferência não a enxerga, o DELETE espera a chave do texto e,
  // depois do commit, a chave estrangeira de `phase_change.text_id` recusa. Resultado: has_history, com tudo no lugar.
  it('C-03: mudança de fase sem commit quando o apagar confere: o banco recusa e o resultado é has_history', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft());
    if (first.status !== 'saved') throw new Error('criação falhou');
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query(
        `insert into phase_change (id, user_id, text_id, from_phase, to_phase, self_assessment, changed_at, received_at)
         values ($1::uuid, $2::uuid, $3::uuid, 'new', 'unraveling', null, now(), now())`,
        [newId(), userId, first.text.id],
      );
      const removing = deleteText(db, userId, first.text.id);
      const blocked = async () => {
        const result = await pool.query(
          `select count(*)::int as total from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock' and query ilike 'delete from "text"%'`,
        );
        return result.rows[0].total as number;
      };
      const deadline = Date.now() + 5000;
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até o DELETE entrar na espera
      while ((await blocked()) < 1 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(await blocked()).toBe(1);
      await holder.query('commit');
      released = true;
      expect(await removing).toEqual({ status: 'has_history' });
      expect(await readText(db, userId, first.text.id)).not.toBeNull();
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  });
  // Batida × apagar (spec 1.9, C-07 e design 4.6): as duas pegam a trava do usuário. Uma transação à parte grava a sessão e
  // segura a trava; o apagar espera nela (o banco mostra a espera) e, depois do commit, enxerga a sessão e recusa.
  async function waitForUserLock() {
    const deadline = Date.now() + 5000;
    for (;;) {
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até a trava ter um esperando
      const result = await pool.query(
        `select count(*)::int as total from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and query ilike 'select pg_advisory_xact_lock%'`,
      );
      if (result.rows[0].total >= 1 || Date.now() > deadline) return result.rows[0].total as number;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  const sessionOf = (userId: string, textId: string, variantId: string) => ({
    id: newId(),
    userId,
    textId,
    variantId,
    mode: 'unravel' as const,
    startedAt: new Date(Date.now() - 120_000),
    endedAt: new Date(Date.now() - 60_000),
    activeSeconds: 60,
  });

  it('C-07: batida gravada antes do apagar: o apagar espera a trava, depois recusa com has_history', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft());
    if (first.status !== 'saved') throw new Error('criação falhou');
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let inserted!: () => void;
    const insertedSignal = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    const beating = db.transaction(async (tx) => {
      await recordStudySession(tx, userId, sessionOf(userId, first.text.id, first.text.variants[0]?.id ?? ''));
      inserted();
      await gate;
    });
    await insertedSignal;
    const removing = deleteText(db, userId, first.text.id);
    try {
      expect(await waitForUserLock()).toBe(1);
    } finally {
      open();
    }
    await beating;
    expect(await removing).toEqual({ status: 'has_history' });
    expect(await readText(db, userId, first.text.id)).not.toBeNull();
    expect(await db.select().from(schema.studySession).where(eq(schema.studySession.userId, userId))).toHaveLength(1);
  });

  it('C-08: apagar vence a batida: a batida espera a trava, acha o texto sem linha e volta recorded, sem erro', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft());
    if (first.status !== 'saved') throw new Error('criação falhou');
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let locked!: () => void;
    const lockedSignal = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const removing = db.transaction(async (tx) => {
      await lockUser(tx, userId);
      await tx.delete(textTable).where(eq(textTable.id, first.text.id));
      locked();
      await gate;
    });
    await lockedSignal;
    const beating = recordStudySession(db, userId, sessionOf(userId, first.text.id, first.text.variants[0]?.id ?? ''));
    try {
      expect(await waitForUserLock()).toBe(1);
    } finally {
      open();
    }
    await removing;
    expect(await beating).toEqual({ status: 'recorded' });
    expect(await db.select().from(schema.studySession).where(eq(schema.studySession.userId, userId))).toHaveLength(0);
  });

  // Sessão ainda sem commit e fora da trava (um escritor que não a pega): a conferência não a enxerga, o DELETE espera a
  // chave do texto e, depois do commit, a chave estrangeira de `study_session.text_id` recusa. Resultado: has_history.
  it('C-07: sessão sem commit quando o apagar confere: o banco recusa e o resultado é has_history', async () => {
    const userId = await freshUser();
    const first = await saveText(db, userId, draft());
    if (first.status !== 'saved') throw new Error('criação falhou');
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query(
        `insert into study_session (id, user_id, text_id, variant_id, mode, started_at, ended_at, active_seconds, received_at)
         values ($1::uuid, $2::uuid, $3::uuid, null, 'unravel', now() - interval '2 minutes', now() - interval '1 minute', 60, now())`,
        [newId(), userId, first.text.id],
      );
      const removing = deleteText(db, userId, first.text.id);
      const blocked = async () => {
        const result = await pool.query(
          `select count(*)::int as total from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock' and query ilike 'delete from "text"%'`,
        );
        return result.rows[0].total as number;
      };
      const deadline = Date.now() + 5000;
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até o DELETE entrar na espera
      while ((await blocked()) < 1 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(await blocked()).toBe(1);
      await holder.query('commit');
      released = true;
      expect(await removing).toEqual({ status: 'has_history' });
      expect(await readText(db, userId, first.text.id)).not.toBeNull();
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  });
});
