import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { audioFile, textVariant, user } from '../db/schema';
import { createMemoryStorage } from '../storage/memory-storage';
import { deleteText, saveText } from '../texts/texts';
import { asInput, draft } from '../texts/texts.fixtures';
import { confirmUpload, startUpload } from './audio';
import { PEAKS, uploadAudio } from './audio.fixtures';

// Conexões de verdade, como em texts.concurrency.db.test.ts: a trava do usuário e a ordem "arquivo só depois do
// commit" só aparecem com transações de verdade. Banco próprio desta suíte, criado e apagado aqui.
const DB_NAME = `app_test_audio_${randomUUID().replaceAll('-', '')}`;

function withDatabase(url: string, database: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

describe('áudio (gravações simultâneas)', () => {
  let pool: Pool;
  let observer: Pool;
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
    // Conexão à parte: só vê o que já foi confirmado (commit) pelas transações do app.
    observer = new Pool({ connectionString: withDatabase(base, DB_NAME), max: 2 });
    db = drizzle(pool, { schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder: 'src/server/db/migrations' });
  });
  afterAll(async () => {
    await pool.end();
    await observer.end();
    const admin = new Pool({ connectionString: withDatabase(process.env.TEST_DATABASE_URL ?? '', 'postgres'), max: 1 });
    try {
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

  async function freshText(userId: string, storage = createMemoryStorage()) {
    const saved = await saveText(db, userId, draft(), storage);
    if (saved.status !== 'saved') throw new Error('criação falhou');
    return { text: saved.text, variantId: saved.text.variants[0]?.id ?? '' };
  }

  // Um envio pronto para confirmar: pedido, arquivo "enviado", ainda `pending`.
  async function pendingUpload(userId: string, variantId: string, storage: ReturnType<typeof createMemoryStorage>) {
    const started = await startUpload(db, storage, userId, { variantId, fileName: 'a.mp3', sizeBytes: 1000 });
    if (started.status !== 'ok') throw new Error('start');
    const [row] = await db.select().from(audioFile).where(eq(audioFile.id, started.audioFileId));
    storage.upload(row?.storageKey ?? '', { sizeBytes: 1000, contentType: 'audio/mpeg' });
    return { audioFileId: started.audioFileId, key: row?.storageKey ?? '' };
  }

  const waiting = async () => {
    const result = await pool.query(
      `select count(*)::int as total from pg_locks
        where locktype = 'advisory' and not granted
          and database = (select oid from pg_database where datname = current_database())`,
    );
    return result.rows[0].total as number;
  };

  // Uma transação à parte segura a trava do usuário; só soltamos quando as `operations` já estão na fila (pg_locks).
  // Sem `lockUser` numa delas, ela passaria direto e a fila teria menos gente.
  async function withHeldLock<T extends Promise<unknown>[]>(
    userId: string,
    start: () => [...T],
  ): Promise<{ [K in keyof T]: Awaited<T[K]> }> {
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`text-save:${userId}`]);
      const running = start();
      const deadline = Date.now() + 5000;
      // biome-ignore lint/performance/noAwaitInLoops: polling sequencial até as operações entrarem na fila
      while ((await waiting()) < running.length && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(await waiting()).toBe(running.length);
      await holder.query('commit');
      released = true;
      return (await Promise.all(running)) as { [K in keyof T]: Awaited<T[K]> };
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  }

  const storedKeys = (storage: ReturnType<typeof createMemoryStorage>) => [...storage.objects.keys()].sort();

  it('C-07: duas confirmações ao mesmo tempo na mesma variante: fica ligado o último, sem registro ligado a arquivo apagado', async () => {
    const userId = await freshUser();
    const storage = createMemoryStorage();
    const { variantId } = await freshText(userId, storage);
    const first = await pendingUpload(userId, variantId, storage);
    const second = await pendingUpload(userId, variantId, storage);
    const confirm = (upload: { audioFileId: string }) =>
      confirmUpload(db, storage, userId, {
        audioFileId: upload.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });

    const results = await withHeldLock(userId, () => [confirm(first), confirm(second)]);

    expect(results.map((result) => result.status)).toEqual(['ready', 'ready']);
    const [variant] = await db.select().from(textVariant).where(eq(textVariant.id, variantId));
    const linkedId = variant?.audioFileId;
    expect([first.audioFileId, second.audioFileId]).toContain(linkedId);
    const rows = await db.select().from(audioFile).where(eq(audioFile.userId, userId));
    // O ligado existe e o arquivo dele está no storage; o outro foi solto: sem registro e sem arquivo.
    expect(rows.map((row) => row.id)).toEqual([linkedId]);
    expect(storedKeys(storage)).toEqual([rows[0]?.storageKey]);
  });

  it('C-07: a mesma confirmação duas vezes ao mesmo tempo dá o mesmo resultado e mantém o arquivo', async () => {
    const userId = await freshUser();
    const storage = createMemoryStorage();
    const { variantId } = await freshText(userId, storage);
    const upload = await pendingUpload(userId, variantId, storage);
    const confirm = () =>
      confirmUpload(db, storage, userId, {
        audioFileId: upload.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      });

    const [a, b] = await withHeldLock(userId, () => [confirm(), confirm()]);

    expect(a).toEqual(b);
    expect(a.status).toBe('ready');
    expect(storedKeys(storage)).toEqual([upload.key]);
    const [variant] = await db.select().from(textVariant).where(eq(textVariant.id, variantId));
    expect(variant?.audioFileId).toBe(upload.audioFileId);
  });

  it('C-07: confirmar junto com apagar o texto não deixa registro nem arquivo', async () => {
    const userId = await freshUser();
    const storage = createMemoryStorage();
    const { text, variantId } = await freshText(userId, storage);
    const upload = await pendingUpload(userId, variantId, storage);

    const [confirmed] = await withHeldLock(userId, () => [
      confirmUpload(db, storage, userId, {
        audioFileId: upload.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      }),
      deleteText(db, userId, text.id, storage),
    ]);

    // Confirmou e o apagar levou o arquivo junto, ou o texto saiu antes e a confirmação viu que não existe mais.
    expect(['ready', 'not-found']).toContain(confirmed.status);
    expect(await db.select().from(audioFile).where(eq(audioFile.userId, userId))).toEqual([]);
    expect(storedKeys(storage)).toEqual([]);
  });

  it('C-07: confirmar junto com o Salvar que tira a variante não deixa registro ligado a arquivo apagado', async () => {
    const userId = await freshUser();
    const storage = createMemoryStorage();
    const created = await saveText(
      db,
      userId,
      draft({
        variants: ['A', 'B'].map((label) => ({
          label,
          fullTranslation: '',
          audioFileId: null,
          sentences: [{ original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null }],
        })),
      }),
      storage,
    );
    if (created.status !== 'saved') throw new Error('criação falhou');
    const variantId = created.text.variants[1]?.id ?? '';
    const upload = await pendingUpload(userId, variantId, storage);

    await withHeldLock(userId, () => [
      confirmUpload(db, storage, userId, {
        audioFileId: upload.audioFileId,
        variantId,
        durationMs: 1000,
        peaks: PEAKS,
      }),
      saveText(db, userId, asInput(created.text, { variants: asInput(created.text).variants.slice(0, 1) }), storage),
    ]);

    expect(await db.select().from(audioFile).where(eq(audioFile.userId, userId))).toEqual([]);
    expect(storedKeys(storage)).toEqual([]);
  });

  // Como `withHeldLock`, mas as operações entram na fila uma de cada vez: a trava do Postgres atende na ordem da fila,
  // então a ordem em que são pedidas é a ordem em que rodam.
  async function withHeldLockInOrder<T extends (() => Promise<unknown>)[]>(userId: string, starts: [...T]) {
    const holder = await pool.connect();
    let released = false;
    try {
      await holder.query('begin');
      await holder.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`text-save:${userId}`]);
      const running: Promise<unknown>[] = [];
      for (const start of starts) {
        running.push(start());
        const deadline = Date.now() + 5000;
        // biome-ignore lint/performance/noAwaitInLoops: a próxima só entra quando esta já está na fila
        while ((await waiting()) < running.length && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect(await waiting()).toBe(running.length);
      }
      await holder.query('commit');
      released = true;
      return (await Promise.all(running)) as { [K in keyof T]: Awaited<ReturnType<T[K]>> };
    } finally {
      if (!released) await holder.query('rollback');
      holder.release();
    }
  }

  // C-06 (1.5): trocar o áudio e salvar ao mesmo tempo nunca deixam tempo do áudio antigo no novo, em nenhuma ordem.
  describe('C-06: trocar o áudio e salvar tempos ao mesmo tempo', () => {
    // Variante com áudio e três frases marcadas, mais um envio novo pendente para trocar o áudio.
    async function markedWithPendingUpload() {
      const userId = await freshUser();
      const storage = createMemoryStorage();
      const { text, variantId } = await freshText(userId, storage);
      const first = await uploadAudio(db, storage, userId, variantId);
      const marked = asInput(text);
      const [variant] = marked.variants;
      if (!variant) throw new Error('sem variante');
      variant.audioFileId = first.audioFileId;
      variant.sentences = variant.sentences.map((item, index) => ({
        ...item,
        startMs: index * 1000,
        endMs: (index + 1) * 1000,
      }));
      const saved = await saveText(db, userId, marked, storage);
      if (saved.status !== 'saved') throw new Error('marcar falhou');
      const replacement = await pendingUpload(userId, variantId, storage);
      const confirm = () =>
        confirmUpload(db, storage, userId, {
          audioFileId: replacement.audioFileId,
          variantId,
          durationMs: 8300,
          peaks: PEAKS,
        });
      return { userId, storage, variantId, saved: saved.text, oldAudioId: first.audioFileId, replacement, confirm };
    }
    const timesInDb = async (variantId: string) =>
      (await pool.query('select start_ms, end_ms from sentence where variant_id = $1 order by position', [variantId]))
        .rows;

    it('a confirmação entra primeiro: o Salvar com o áudio antigo grava o resto e descarta os tempos', async () => {
      const ctx = await markedWithPendingUpload();
      // Aba antiga: ainda com o áudio e os tempos de antes.
      const stale = asInput(ctx.saved, { title: 'Editado na aba antiga' });

      const [confirmed, saved] = await withHeldLockInOrder(ctx.userId, [
        ctx.confirm,
        () => saveText(db, ctx.userId, stale, ctx.storage),
      ]);

      expect(confirmed.status).toBe('ready');
      if (saved.status !== 'saved') throw new Error(`esperava salvo, veio ${saved.status}`);
      expect(saved.timingsDiscarded).toEqual([ctx.variantId]);
      expect(saved.text.title).toBe('Editado na aba antiga');
      expect(saved.text.variants[0]?.audioFileId).toBe(ctx.replacement.audioFileId);
      expect(await timesInDb(ctx.variantId)).toEqual([
        { start_ms: null, end_ms: null },
        { start_ms: null, end_ms: null },
        { start_ms: null, end_ms: null },
      ]);
    });

    it('o Salvar entra primeiro: a confirmação apaga os tempos que ele acabou de gravar', async () => {
      const ctx = await markedWithPendingUpload();
      // A aba atual ajusta os fins para 900, 1 900 e 2 900.
      const moved = asInput(ctx.saved);
      moved.variants = moved.variants.map((variant) => ({
        ...variant,
        sentences: variant.sentences.map((item, index) => ({ ...item, endMs: (index + 1) * 1000 - 100 })),
      }));

      const [saved, confirmed] = await withHeldLockInOrder(ctx.userId, [
        () => saveText(db, ctx.userId, moved, ctx.storage),
        ctx.confirm,
      ]);

      if (saved.status !== 'saved') throw new Error(`esperava salvo, veio ${saved.status}`);
      // Rodou antes da troca: o áudio ainda era o antigo e os tempos valeram naquele instante.
      expect(saved.timingsDiscarded).toEqual([]);
      expect(saved.text.variants[0]?.sentences.map((item) => item.endMs)).toEqual([900, 1900, 2900]);
      expect(confirmed.status).toBe('ready');
      expect(await timesInDb(ctx.variantId)).toEqual([
        { start_ms: null, end_ms: null },
        { start_ms: null, end_ms: null },
        { start_ms: null, end_ms: null },
      ]);
      const [variant] = (await pool.query('select audio_file_id from text_variant where id = $1', [ctx.variantId]))
        .rows;
      expect(variant.audio_file_id).toBe(ctx.replacement.audioFileId);
    });
  });

  // O armazenamento só é tocado depois do commit: dentro de `delete`, outra conexão já tem de ver o banco como ficou.
  // Sem isto um erro depois do commit... ou antes dele... deixaria registro ligado a arquivo apagado.
  describe('C-05: o arquivo só sai depois do commit', () => {
    async function seenFromOutside<T>(query: string, params: unknown[]): Promise<T[]> {
      return (await observer.query(query, params)).rows as T[];
    }

    it('trocar o áudio', async () => {
      const userId = await freshUser();
      const storage = createMemoryStorage();
      const { variantId } = await freshText(userId, storage);
      const first = await uploadAudio(db, storage, userId, variantId);
      const seen: (string | null)[] = [];
      storage.onDelete = async () => {
        const [row] = await seenFromOutside<{ audio_file_id: string | null }>(
          'select audio_file_id from text_variant where id = $1',
          [variantId],
        );
        seen.push(row?.audio_file_id ?? null);
      };
      const second = await uploadAudio(db, storage, userId, variantId);
      expect(storage.deleted).toEqual([first.key]);
      expect(seen).toEqual([second.audioFileId]);
    });

    it('apagar o texto', async () => {
      const userId = await freshUser();
      const storage = createMemoryStorage();
      const { text, variantId } = await freshText(userId, storage);
      await uploadAudio(db, storage, userId, variantId);
      const seen: number[] = [];
      storage.onDelete = async () => {
        const rows = await seenFromOutside('select 1 from text where id = $1', [text.id]);
        seen.push(rows.length);
      };
      await deleteText(db, userId, text.id, storage);
      expect(storage.deleted).toHaveLength(1);
      expect(seen).toEqual([0]);
    });

    it('apagar a variante ao salvar', async () => {
      const userId = await freshUser();
      const storage = createMemoryStorage();
      const created = await saveText(
        db,
        userId,
        draft({
          variants: ['A', 'B'].map((label) => ({
            label,
            fullTranslation: '',
            audioFileId: null,
            sentences: [
              { original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
            ],
          })),
        }),
        storage,
      );
      if (created.status !== 'saved') throw new Error('criação falhou');
      const droppedId = created.text.variants[1]?.id ?? '';
      await uploadAudio(db, storage, userId, droppedId);
      const seen: number[] = [];
      storage.onDelete = async () => {
        const rows = await seenFromOutside('select 1 from text_variant where id = $1', [droppedId]);
        seen.push(rows.length);
      };
      await saveText(
        db,
        userId,
        asInput(created.text, { variants: asInput(created.text).variants.slice(0, 1) }),
        storage,
      );
      expect(storage.deleted).toHaveLength(1);
      expect(seen).toEqual([0]);
    });
  });
});
