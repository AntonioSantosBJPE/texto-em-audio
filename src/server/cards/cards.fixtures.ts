import { eq } from 'drizzle-orm';
import { newId } from '@/shared/lib/id';
import { audioFile, sentence, tag, textTag, textVariant, user } from '../db/schema';
import { type Executor, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { addAllCards } from './cards';

// O que os testes de banco dos cards montam.
export async function createCardsUser(db: Executor): Promise<string> {
  const id = newId();
  await db.insert(user).values({ id, name: 'eu', email: `${id}@exemplo.com` });
  return id;
}

// Três frases nos cards, com tradução; `audio` deixa a Escuta pronta.
export async function seedCards(db: Executor, userId: string, { audio = false } = {}) {
  const input = draft();
  for (const variant of input.variants) for (const item of variant.sentences) item.translation = 'tradução';
  const saved = await saveText(db, userId, input);
  if (saved.status !== 'saved') throw new Error('salvar falhou');
  const variantId = saved.text.variants[0]?.id ?? '';
  if (audio) {
    const audioFileId = newId();
    await db.insert(audioFile).values({
      id: audioFileId,
      userId,
      storageKey: `audio/${userId}/${audioFileId}.mp3`,
      fileName: 'a.mp3',
      mimeType: 'audio/mpeg',
      sizeBytes: 1,
      durationMs: 9000,
      peaks: [1],
      status: 'ready',
    });
    await db.update(textVariant).set({ audioFileId }).where(eq(textVariant.id, variantId));
    await db.update(sentence).set({ startMs: 0, endMs: 1000 }).where(eq(sentence.variantId, variantId));
  }
  await addAllCards(db, userId, variantId);
  return { textId: saved.text.id, sentenceId: saved.text.variants[0]?.sentences[0]?.id ?? '' };
}

export async function tagText(db: Executor, userId: string, textId: string, names: readonly string[]) {
  for (const [position, name] of names.entries()) {
    const id = newId();
    // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
    await db.insert(tag).values({ id, userId, name });
    await db.insert(textTag).values({ textId, tagId: id, position });
  }
}
