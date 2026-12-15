import { readFileSync } from 'node:fs';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { type Auth, createAuth } from '../auth/create-auth';
import { createMemoryStorage } from '../storage/memory-storage';
import { listTexts } from '../texts/texts';
import { account, audioFile, listen, phaseChange, sentence, textTable, textVariant, user } from './schema';
import { seedAccount } from './seed';
import { seedTexts } from './seed-texts';
import { useTestDb } from './test-db';

const PASSWORD = 'uma frase de teste longa';

describe('seedAccount', () => {
  const getDb = useTestDb();
  let auth: Auth;
  beforeEach(() => {
    auth = createAuth({ db: getDb(), secret: 'x'.repeat(32), appUrl: 'http://localhost:5173', secureCookies: false });
  });

  it('cria a conta uma vez e não duplica na segunda rodada', async () => {
    expect(await seedAccount(auth, { email: 'Seed@Exemplo.com', password: PASSWORD })).toBe('criada');
    expect(await seedAccount(auth, { email: 'seed@exemplo.com', password: PASSWORD })).toBe('existente');
    const users = await getDb().select().from(user);
    expect(users.map((row) => row.email)).toEqual(['seed@exemplo.com']);
    expect(
      await getDb()
        .select()
        .from(account)
        .where(eq(account.userId, users[0]?.id ?? '')),
    ).toHaveLength(1);
  });

  it('a conta semeada entra com a senha dada', async () => {
    await seedAccount(auth, { email: 'seed@exemplo.com', password: PASSWORD });
    const ctx = await auth.$context;
    const found = await ctx.internalAdapter.findUserByEmail('seed@exemplo.com', { includeAccounts: true });
    const hash = found?.accounts.find((row) => row.providerId === 'credential')?.password ?? '';
    expect(await ctx.password.verify({ hash, password: PASSWORD })).toBe(true);
    expect(await ctx.password.verify({ hash, password: 'outra frase qualquer' })).toBe(false);
  });
});

describe('seedTexts', () => {
  const getDb = useTestDb();
  let userId: string;
  beforeEach(async () => {
    userId = newId();
    await getDb()
      .insert(user)
      .values({ id: userId, name: 'seed', email: `seed-${userId}@exemplo.com` });
  });

  it('cria 5 textos fictícios (um incompleto e um arquivado), um com duas variantes, e não duplica na segunda rodada', async () => {
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 5, existing: 0, audios: 0, marked: 0 });
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 0, existing: 5, audios: 0, marked: 0 });
    const texts = await listTexts(getDb(), userId);
    expect(texts.map((text) => [text.number, text.phase]).sort()).toEqual([
      [1, 'new'],
      [2, 'practicing'],
      [3, 'mastering'],
      [4, 'new'],
      [5, 'mastering'],
    ]);
    expect(texts.every((text) => text.tags.includes('exemplo'))).toBe(true);
    expect(texts.filter((text) => text.incompleteReason === 'sentences').map((text) => text.title)).toEqual([
      'The Night Market',
    ]);
    expect(texts.filter((text) => text.archived).map((text) => text.title)).toEqual(['A Quiet Harbor']);
    const variants = await getDb().select().from(textVariant);
    expect(variants.filter((variant) => variant.label !== '').map((variant) => variant.label)).toEqual([
      'Sem contrações',
      'Com contrações',
    ]);
    expect(await getDb().select().from(textVariant)).toHaveLength(6);
  });

  it('traz um texto totalmente traduzido, um pela metade e um sem nada, e a segunda rodada não muda isso', async () => {
    await seedTexts(getDb(), userId);
    await seedTexts(getDb(), userId);
    const rows = await getDb()
      .select({
        title: textTable.title,
        full: textVariant.fullTranslation,
        translation: sentence.translation,
        note: sentence.note,
      })
      .from(sentence)
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .innerJoin(textTable, eq(textTable.id, textVariant.textId));
    const of = (title: string) => rows.filter((row) => row.title === title);
    expect(of('The Corner Bakery')).toHaveLength(4);
    expect(of('The Corner Bakery').every((row) => row.translation !== '' && row.full !== '')).toBe(true);
    expect(of('The Corner Bakery').some((row) => row.note.includes('\n'))).toBe(true);
    const half = of('A Rainy Saturday').filter((row) => row.full !== '');
    expect(half.filter((row) => row.translation !== '')).toHaveLength(2);
    expect(half.filter((row) => row.translation === '')).toHaveLength(2);
    expect(of('The Lost Key').every((row) => row.translation === '' && row.note === '' && row.full === '')).toBe(true);
  });

  it('põe escutas em dois textos (a mais recente em A Rainy Saturday) e a segunda rodada não repete', async () => {
    await seedTexts(getDb(), userId);
    await seedTexts(getDb(), userId);
    const list = await listTexts(getDb(), userId);
    const byTitle = Object.fromEntries(list.map((text) => [text.title, text]));
    expect(list.filter((text) => text.listens > 0).map((text) => [text.title, text.listens])).toEqual([
      ['The Lost Key', 10],
      ['A Rainy Saturday', 1],
      ['The Corner Bakery', 3],
    ]);
    expect(Date.parse(byTitle['A Rainy Saturday']?.lastListenAt ?? '')).toBeGreaterThan(
      Date.parse(byTitle['The Corner Bakery']?.lastListenAt ?? ''),
    );
    const rows = await getDb().select().from(listen);
    expect(rows.every((row) => row.userId === userId && row.source === 'study')).toBe(true);
    expect(rows.find((row) => row.textId === byTitle['A Rainy Saturday']?.id)?.phase).toBe('practicing');
  });

  it('dá histórico de fases e escutas em três fases à The Lost Key, sem repetir na segunda rodada', async () => {
    await seedTexts(getDb(), userId);
    await seedTexts(getDb(), userId);
    const list = await listTexts(getDb(), userId);
    const key = list.find((text) => text.title === 'The Lost Key');
    expect(key?.hasHistory).toBe(true);
    const changes = await getDb()
      .select()
      .from(phaseChange)
      .where(eq(phaseChange.textId, key?.id ?? ''));
    expect(changes).toHaveLength(5);
    expect(changes.filter((change) => change.selfAssessment === null).map((change) => change.toPhase)).toEqual([
      'unraveling',
    ]);
    const heard = await getDb()
      .select()
      .from(listen)
      .where(eq(listen.textId, key?.id ?? ''));
    expect([...new Set(heard.map((row) => row.phase))].sort()).toEqual(['mastering', 'practicing', 'unraveling']);
  });

  it('um texto já presente é pulado e os outros entram', async () => {
    await seedTexts(getDb(), userId);
    await getDb().delete(textTable).where(eq(textTable.title, 'The Night Market'));
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 1, existing: 4, audios: 0, marked: 0 });
    expect(await listTexts(getDb(), userId)).toHaveLength(5);
  });

  describe('áudios do seed', () => {
    const SEED_DIR = 'seed/audio';
    const reasons = async () =>
      Object.fromEntries((await listTexts(getDb(), userId)).map((text) => [text.title, text.incompleteReason]));

    it('cobre os três casos: completo, falta o áudio de uma variante e sem frases', async () => {
      const storage = createMemoryStorage();
      expect(await seedTexts(getDb(), userId, { storage, dir: SEED_DIR })).toEqual({
        created: 5,
        existing: 0,
        audios: 3,
        marked: 2,
      });
      expect(await reasons()).toEqual({
        // Todo marcado; com áudio e sem marcação.
        'The Corner Bakery': null,
        'The Lost Key': 'marking',
        'A Rainy Saturday': 'audio',
        'The Night Market': 'sentences',
        'A Quiet Harbor': 'audio',
      });
      expect(storage.objects.size).toBe(3);
    });

    it('grava duração, onda e tamanho do manifest, com o arquivo no storage e o tipo pela extensão', async () => {
      const storage = createMemoryStorage();
      await seedTexts(getDb(), userId, { storage, dir: SEED_DIR });
      const manifest = JSON.parse(readFileSync(`${SEED_DIR}/manifest.json`, 'utf8')) as {
        tracks: { id: string; durationMs: number; peaks: number[] }[];
      };
      const rows = await getDb().select().from(audioFile);
      expect(rows).toHaveLength(3);
      const first = rows.find((row) => row.fileName === 'exemplo-1.mp3');
      const track = manifest.tracks.find((item) => item.id === 'exemplo-1');
      expect(first).toMatchObject({
        status: 'ready',
        mimeType: 'audio/mpeg',
        durationMs: track?.durationMs,
        peaks: track?.peaks,
        sizeBytes: readFileSync(`${SEED_DIR}/exemplo-1.mp3`).byteLength,
      });
      expect(rows.find((row) => row.fileName === 'exemplo-2.m4a')?.mimeType).toBe('audio/mp4');
      for (const row of rows) {
        expect(storage.objects.get(row.storageKey)).toEqual({ sizeBytes: row.sizeBytes, contentType: row.mimeType });
        expect(row.storageKey.startsWith(`audio/${userId}/`)).toBe(true);
      }
    });

    it('é idempotente: a segunda rodada não envia nem registra nada de novo', async () => {
      const storage = createMemoryStorage();
      await seedTexts(getDb(), userId, { storage, dir: SEED_DIR });
      const before = (await getDb().select().from(audioFile)).map((row) => row.id).sort();
      expect(await seedTexts(getDb(), userId, { storage, dir: SEED_DIR })).toEqual({
        created: 0,
        existing: 5,
        audios: 0,
        marked: 0,
      });
      expect((await getDb().select().from(audioFile)).map((row) => row.id).sort()).toEqual(before);
      expect(storage.objects.size).toBe(3);
    });

    it('banco já semeado sem áudio recebe os que faltam', async () => {
      await seedTexts(getDb(), userId);
      expect((await reasons())['The Corner Bakery']).toBe('audio');
      const storage = createMemoryStorage();
      expect(await seedTexts(getDb(), userId, { storage, dir: SEED_DIR })).toEqual({
        created: 0,
        existing: 5,
        audios: 3,
        marked: 2,
      });
      expect((await reasons())['The Corner Bakery']).toBeNull();
    });

    describe('marcação do seed', () => {
      const timesOf = async (title: string) => {
        const rows = await getDb()
          .select({ startMs: sentence.startMs, endMs: sentence.endMs })
          .from(sentence)
          .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
          .innerJoin(textTable, eq(textTable.id, textVariant.textId))
          .where(eq(textTable.title, title))
          .orderBy(textVariant.position, sentence.position);
        return rows.map((row) => [row.startMs, row.endMs]);
      };

      it('um texto todo marcado, um pela metade e um com áudio e sem marcação', async () => {
        await seedTexts(getDb(), userId, { storage: createMemoryStorage(), dir: SEED_DIR });
        expect(await timesOf('The Corner Bakery')).toEqual([
          [0, 1200],
          [1200, 3600],
          [3600, 5700],
          [5700, 8300],
        ]);
        // A primeira variante pela metade; a segunda, sem áudio, sem marcação.
        expect(await timesOf('A Rainy Saturday')).toEqual([
          [0, 1000],
          [1000, 2900],
          [null, null],
          [null, null],
          [null, null],
          [null, null],
          [null, null],
          [null, null],
        ]);
        expect((await timesOf('The Lost Key')).every(([start, end]) => start === null && end === null)).toBe(true);
      });

      it('banco já semeado só com áudio recebe os tempos que faltam, sem sobrescrever marcação existente', async () => {
        const storage = createMemoryStorage();
        await seedTexts(getDb(), userId, { storage, dir: SEED_DIR });
        // A pessoa refez a marcação do primeiro texto e apagou a do segundo.
        await getDb()
          .update(sentence)
          .set({ startMs: 10, endMs: 20 })
          .where(
            eq(
              sentence.id,
              (
                await getDb()
                  .select({ id: sentence.id })
                  .from(sentence)
                  .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
                  .innerJoin(textTable, eq(textTable.id, textVariant.textId))
                  .where(and(eq(textTable.title, 'The Corner Bakery'), eq(sentence.position, 0)))
              )[0]?.id ?? '',
            ),
          );
        const before = await timesOf('The Corner Bakery');
        const again = await seedTexts(getDb(), userId, { storage, dir: SEED_DIR });
        expect(again.marked).toBe(0);
        expect(await timesOf('The Corner Bakery')).toEqual(before);
        expect(before[0]).toEqual([10, 20]);
      });

      it('texto semeado antes da marcação (só áudio) recebe os tempos', async () => {
        await seedTexts(getDb(), userId);
        const storage = createMemoryStorage();
        const result = await seedTexts(getDb(), userId, { storage, dir: SEED_DIR });
        expect(result.marked).toBe(2);
        expect((await timesOf('The Corner Bakery')).every(([start]) => start !== null)).toBe(true);
      });

      it('o áudio que o usuário enviou no lugar do seed não recebe tempo', async () => {
        await seedTexts(getDb(), userId);
        const [variant] = await getDb()
          .select({ id: textVariant.id })
          .from(textVariant)
          .innerJoin(textTable, eq(textTable.id, textVariant.textId))
          .where(eq(textTable.title, 'The Corner Bakery'));
        const mine = newId();
        await getDb()
          .insert(audioFile)
          .values({
            id: mine,
            userId,
            storageKey: `audio/${userId}/${mine}.mp3`,
            fileName: 'meu.mp3',
            mimeType: 'audio/mpeg',
            sizeBytes: 10,
            durationMs: 1000,
            status: 'ready',
            peaks: new Array(1000).fill(1),
          });
        await getDb()
          .update(textVariant)
          .set({ audioFileId: mine })
          .where(eq(textVariant.id, variant?.id ?? ''));
        await seedTexts(getDb(), userId, { storage: createMemoryStorage(), dir: SEED_DIR });
        expect((await timesOf('The Corner Bakery')).every(([start]) => start === null)).toBe(true);
      });
    });

    it('não troca o áudio que o usuário já enviou', async () => {
      await seedTexts(getDb(), userId);
      const [variant] = await getDb()
        .select({ id: textVariant.id })
        .from(textVariant)
        .innerJoin(textTable, eq(textTable.id, textVariant.textId))
        .where(eq(textTable.title, 'The Corner Bakery'));
      const mine = newId();
      await getDb()
        .insert(audioFile)
        .values({
          id: mine,
          userId,
          storageKey: `audio/${userId}/${mine}.mp3`,
          fileName: 'meu.mp3',
          mimeType: 'audio/mpeg',
          sizeBytes: 10,
          durationMs: 1000,
          status: 'ready',
          peaks: new Array(1000).fill(1),
        });
      await getDb()
        .update(textVariant)
        .set({ audioFileId: mine })
        .where(eq(textVariant.id, variant?.id ?? ''));
      const storage = createMemoryStorage();
      expect((await seedTexts(getDb(), userId, { storage, dir: SEED_DIR })).audios).toBe(2);
      const [after] = await getDb()
        .select()
        .from(textVariant)
        .where(eq(textVariant.id, variant?.id ?? ''));
      expect(after?.audioFileId).toBe(mine);
      expect(storage.objects.size).toBe(2);
      expect((await getDb().select().from(audioFile)).map((row) => row.fileName).sort()).toEqual([
        'exemplo-2.m4a',
        'exemplo-3.mp3',
        'meu.mp3',
      ]);
    });
  });
});
