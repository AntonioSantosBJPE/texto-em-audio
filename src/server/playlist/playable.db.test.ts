import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { startUpload } from '../audio/audio';
import { uploadAudio } from '../audio/audio.fixtures';
import { listen, textTable, textVariant, user, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { createMemoryStorage, type MemoryStorage } from '../storage/memory-storage';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { readPlayableTexts } from './playable';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('C-01: textos tocáveis (banco)', () => {
  const getDb = useTestDb();
  let storage: MemoryStorage;
  let me: string;
  let other: string;
  beforeEach(async () => {
    storage = createMemoryStorage(() => new Date('2026-12-10T08:00:00Z'));
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function createText(userId: string, title: string, options: { labels?: string[]; tags?: string[] } = {}) {
    const labels = options.labels ?? ['A'];
    const result = await saveText(
      getDb(),
      userId,
      draft({
        title,
        tags: options.tags ?? [],
        variants: labels.map((label) => ({
          label,
          fullTranslation: '',
          audioFileId: null,
          sentences: [{ original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null }],
        })),
      }),
      storage,
    );
    if (result.status !== 'saved') throw new Error('salvar falhou');
    return { id: result.text.id, number: result.text.number, variantIds: result.text.variants.map((v) => v.id) };
  }
  const withAudio = async (userId: string, text: { variantIds: string[] }, index = 0) => {
    await uploadAudio(getDb(), storage, userId, text.variantIds[index] ?? '');
  };
  const read = (userId = me) => readPlayableTexts(getDb(), userId);

  it('conta sem texto: lista vazia e velocidade 1', async () => {
    expect(await read()).toEqual({ status: 'ok', texts: [], playbackRate: 1 });
  });

  it('devolve número, título, fase, tags na ordem escolhida, variante, duração e escutas', async () => {
    const text = await createText(me, 'Minha aula', { tags: ['zebra', 'abelha'] });
    await withAudio(me, text);
    await getDb().update(textTable).set({ phase: 'practicing' }).where(eq(textTable.id, text.id));
    await getDb()
      .insert(listen)
      .values(
        [1, 2, 3].map((n) => ({
          id: newId(),
          userId: me,
          textId: text.id,
          variantId: text.variantIds[0] ?? null,
          phase: 'new',
          source: n === 3 ? 'playlist' : 'study',
          listenedAt: new Date(Date.now() - n * 1000),
        })),
      );
    expect(await read()).toEqual({
      status: 'ok',
      playbackRate: 1,
      texts: [
        {
          textId: text.id,
          number: text.number,
          title: 'Minha aula',
          phase: 'practicing',
          tags: ['zebra', 'abelha'],
          variantId: text.variantIds[0],
          durationMs: 8300,
          listens: 3,
          lastListenedAt: expect.any(String),
          idleDays: expect.any(Number),
        },
      ],
    });
  });

  it('só textos com áudio pronto: sem áudio e com envio pendente ficam de fora', async () => {
    const ready = await createText(me, 'Pronto');
    const none = await createText(me, 'Sem áudio');
    const pending = await createText(me, 'Pendente');
    await withAudio(me, ready);
    await startUpload(getDb(), storage, me, {
      variantId: pending.variantIds[0] ?? '',
      fileName: 'p.mp3',
      sizeBytes: 100,
    });
    const result = await read();
    expect(result.texts.map((item) => item.textId)).toEqual([ready.id]);
    expect(result.texts.some((item) => item.textId === none.id)).toBe(false);
  });

  it('um áudio por texto: a primeira variante por posição que tem áudio pronto', async () => {
    const text = await createText(me, 'Duas', { labels: ['Sem áudio', 'Segunda', 'Terceira'] });
    await withAudio(me, text, 2);
    expect((await read()).texts.map((item) => item.variantId)).toEqual([text.variantIds[2]]);
    await withAudio(me, text, 1);
    const result = await read();
    expect(result.texts).toHaveLength(1);
    expect(result.texts[0]?.variantId).toBe(text.variantIds[1]);
  });

  it('texto arquivado não entra, e volta ao desarquivar', async () => {
    const text = await createText(me, 'Arquivado');
    await withAudio(me, text);
    await getDb().update(textTable).set({ archivedAt: new Date() }).where(eq(textTable.id, text.id));
    expect((await read()).texts).toEqual([]);
    await getDb().update(textTable).set({ archivedAt: null }).where(eq(textTable.id, text.id));
    expect((await read()).texts).toHaveLength(1);
  });

  it('só os textos do dono: o outro usuário não aparece, e nem as tags e escutas dele', async () => {
    const mine = await createText(me, 'Meu', { tags: ['comum'] });
    const theirs = await createText(other, 'Deles', { tags: ['comum', 'secreta'] });
    await withAudio(me, mine);
    await withAudio(other, theirs);
    await getDb()
      .insert(listen)
      .values({
        id: newId(),
        userId: other,
        textId: theirs.id,
        variantId: null,
        phase: 'new',
        source: 'study',
        listenedAt: new Date(Date.now() - 1000),
      });
    const mineRead = await read(me);
    expect(mineRead.texts.map((item) => [item.textId, item.tags, item.listens])).toEqual([[mine.id, ['comum'], 0]]);
    const theirRead = await read(other);
    expect(theirRead.texts.map((item) => [item.textId, item.tags, item.listens])).toEqual([
      [theirs.id, ['comum', 'secreta'], 1],
    ]);
  });

  it('um áudio meu ligado a variante de texto de outro não faz o texto dele aparecer para mim', async () => {
    const mine = await createText(me, 'Meu');
    const theirs = await createText(other, 'Deles');
    await withAudio(me, mine);
    const { audioFileId } = await uploadAudio(getDb(), storage, me, mine.variantIds[0] ?? '');
    await getDb()
      .update(textVariant)
      .set({ audioFileId })
      .where(eq(textVariant.id, theirs.variantIds[0] ?? ''));
    expect((await read(me)).texts.map((item) => item.textId)).toEqual([mine.id]);
    expect((await read(other)).texts).toEqual([]);
  });

  it('por número ascendente, não por criação', async () => {
    const first = await createText(me, 'Primeiro');
    const second = await createText(me, 'Segundo');
    const third = await createText(me, 'Terceiro');
    await [third, first, second].reduce((chain, text) => chain.then(() => withAudio(me, text)), Promise.resolve());
    expect((await read()).texts.map((item) => item.number)).toEqual([first.number, second.number, third.number]);
    expect(first.number).toBeLessThan(second.number);
  });

  it('a última escuta é a mais recente de qualquer fase, só de quem pede, em dias do calendário dele', async () => {
    const heard = await createText(me, 'Ouvido');
    const never = await createText(me, 'Nunca');
    await withAudio(me, heard);
    await withAudio(me, never);
    await getDb().insert(userSettings).values({ userId: me, timezone: 'America/Recife' });
    const at = (userId: string, iso: string, phase: 'new' | 'done') => ({
      id: newId(),
      userId,
      textId: heard.id,
      variantId: null,
      phase,
      source: 'study' as const,
      listenedAt: new Date(iso),
    });
    await getDb()
      .insert(listen)
      .values([
        at(me, '2026-03-01T12:00:00Z', 'new'),
        at(me, '2026-03-08T02:00:00Z', 'done'),
        at(other, '2026-03-09T12:00:00Z', 'done'),
      ]);
    const { texts } = await readPlayableTexts(getDb(), me, new Date('2026-03-09T12:00:00Z'));
    expect(texts.map((item) => [item.textId, item.lastListenedAt, item.idleDays])).toEqual([
      [heard.id, '2026-03-08T02:00:00.000Z', 2],
      [never.id, null, null],
    ]);
  });

  it('a velocidade é a padrão de Ajustes de quem pede', async () => {
    await getDb().insert(userSettings).values({ userId: me, defaultPlaybackRate: 0.75 });
    expect((await read(me)).playbackRate).toBe(0.75);
    expect((await read(other)).playbackRate).toBe(1);
  });
});
