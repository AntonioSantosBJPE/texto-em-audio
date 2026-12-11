import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLAYABLE_MAX_VARIANTS } from '@/domain/audio';
import { newId } from '@/shared/lib/id';
import { audioFile, textTable, textVariant, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { createMemoryStorage, type MemoryStorage } from '../storage/memory-storage';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { startUpload } from './audio';
import { uploadAudio } from './audio.fixtures';
import { readPlayableAudios } from './playback';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('C-03: consulta dos áudios para tocar (banco)', () => {
  const getDb = useTestDb();
  let storage: MemoryStorage;
  let me: string;
  let other: string;
  beforeEach(async () => {
    storage = createMemoryStorage(() => new Date('2026-12-10T08:00:00Z'));
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function createText(userId: string, title: string, labels: string[]) {
    const result = await saveText(
      getDb(),
      userId,
      draft({
        title,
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
    return { id: result.text.id, variantIds: result.text.variants.map((variant) => variant.id) };
  }
  const read = (userId: string, ids: string[]) => readPlayableAudios(getDb(), storage, userId, ids);

  it('devolve texto, título, nome da variante, áudio, duração, URL e vencimento, só do que está pronto', async () => {
    const text = await createText(me, 'Minha aula', ['Lenta', 'Rápida']);
    const [slow, fast] = text.variantIds as [string, string];
    const { audioFileId, key } = await uploadAudio(getDb(), storage, me, slow, { name: 'a.m4a' });
    expect(await read(me, [slow, fast])).toEqual([
      {
        variantId: slow,
        textId: text.id,
        title: 'Minha aula',
        variantLabel: 'Lenta',
        audioFileId,
        durationMs: 8300,
        url: `memory://read/${key}?type=audio%2Fmp4&window=${new Date('2026-12-10T06:00:00Z').getTime()}`,
        expiresAt: '2026-12-10T18:00:00.000Z',
      },
    ]);
  });

  it('alheia, inexistente, sem áudio e pendente somem, sem dizer por quê', async () => {
    const mine = await createText(me, 'Meu', ['A', 'B', 'C']);
    const [ready, withoutAudio, pending] = mine.variantIds as [string, string, string];
    await uploadAudio(getDb(), storage, me, ready);
    await startUpload(getDb(), storage, me, { variantId: pending, fileName: 'p.mp3', sizeBytes: 100 });
    const theirs = await createText(other, 'Deles', ['X']);
    const theirVariant = theirs.variantIds[0] ?? '';
    await uploadAudio(getDb(), storage, other, theirVariant);

    const result = await read(me, [theirVariant, newId(), withoutAudio, pending, ready, 'não-é-uuid']);
    expect(result.map((item) => item.variantId)).toEqual([ready]);
    expect(await read(other, [ready])).toEqual([]);
  });

  it('um áudio pendente ligado à variante também não volta', async () => {
    const text = await createText(me, 'Meu', ['A']);
    const variantId = text.variantIds[0] ?? '';
    const { audioFileId } = await uploadAudio(getDb(), storage, me, variantId);
    await getDb().update(audioFile).set({ status: 'pending' }).where(eq(audioFile.id, audioFileId));
    expect(await read(me, [variantId])).toEqual([]);
  });

  it('um áudio de outro usuário ligado à minha variante não volta', async () => {
    const mine = await createText(me, 'Meu', ['A']);
    const variantId = mine.variantIds[0] ?? '';
    const theirs = await createText(other, 'Deles', ['X']);
    const stolen = await uploadAudio(getDb(), storage, other, theirs.variantIds[0] ?? '');
    await getDb().update(textVariant).set({ audioFileId: stolen.audioFileId }).where(eq(textVariant.id, variantId));
    expect(await read(me, [variantId])).toEqual([]);
  });

  it('uma variante de outro usuário ligada a um áudio meu também não volta', async () => {
    const mine = await createText(me, 'Meu', ['A']);
    const theirs = await createText(other, 'Deles', ['X']);
    const theirVariant = theirs.variantIds[0] ?? '';
    const own = await uploadAudio(getDb(), storage, me, mine.variantIds[0] ?? '');
    await getDb().update(textVariant).set({ audioFileId: own.audioFileId }).where(eq(textVariant.id, theirVariant));
    expect(await read(me, [theirVariant])).toEqual([]);
  });

  it('mantém a ordem pedida, sem repetir, e texto arquivado ainda toca', async () => {
    const text = await createText(me, 'Fila', ['A', 'B', 'C']);
    const [a, b, c] = text.variantIds as [string, string, string];
    await [a, b, c].reduce(
      (chain, id) => chain.then(() => uploadAudio(getDb(), storage, me, id)).then(() => undefined),
      Promise.resolve(),
    );
    await getDb().update(textTable).set({ archivedAt: new Date() }).where(eq(textTable.id, text.id));
    expect((await read(me, [c, a, c, b])).map((item) => item.variantLabel)).toEqual(['C', 'A', 'B']);
  });

  it('aceita 500 variantes e recusa 501, sem consultar', async () => {
    const ids = Array.from({ length: PLAYABLE_MAX_VARIANTS }, () => newId());
    expect(await read(me, ids)).toEqual([]);
    await expect(read(me, [...ids, newId()])).rejects.toThrow(RangeError);
  });

  it('o storage fora do ar falha a consulta, sem URL parcial', async () => {
    const text = await createText(me, 'Meu', ['A']);
    const variantId = text.variantIds[0] ?? '';
    await uploadAudio(getDb(), storage, me, variantId);
    storage.failing.sign = true;
    await expect(read(me, [variantId])).rejects.toThrow('storage fora do ar');
  });
});
