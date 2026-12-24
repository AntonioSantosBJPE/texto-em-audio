import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { isLanguage } from '@/domain/settings';
import { textTable } from '../db/schema';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';
import { linkedWordIds, readSentenceSources, syncTextWords } from './sync';

async function backfillText(db: Executor, userId: string, textId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    // Relido sob a trava: um Salvar ou outra carga podem ter chegado antes.
    const [row] = await tx
      .select({ language: textTable.language })
      .from(textTable)
      .where(and(eq(textTable.id, textId), isNull(textTable.wordsSyncedAt)));
    if (!row) return false;
    if (!isLanguage(row.language)) throw new Error('Idioma desconhecido em text');
    const sources = await readSentenceSources(tx, userId, textId);
    await syncTextWords(tx, userId, textId, row.language, sources, await linkedWordIds(tx, userId, textId));
    // A carga não é edição do texto: `updated_at` e `revision` ficam como estavam.
    await tx
      .update(textTable)
      .set({ wordsSyncedAt: new Date(), updatedAt: sql`${textTable.updatedAt}` })
      .where(eq(textTable.id, textId));
    return true;
  });
}

// Extrai as palavras dos textos que ainda não as têm (os de antes do dicionário), uma transação por texto. Devolve
// quantos foram carregados; rodar de novo não faz nada.
export async function backfillWords(db: Executor): Promise<number> {
  const pending = await db
    .select({ id: textTable.id, userId: textTable.userId })
    .from(textTable)
    .where(isNull(textTable.wordsSyncedAt))
    .orderBy(asc(textTable.id));
  let loaded = 0;
  for (const { id, userId } of pending) {
    // Um por vez: cada texto é a sua transação.
    // biome-ignore lint/performance/noAwaitInLoops: a carga é em série de propósito.
    if (await backfillText(db, userId, id)) loaded++;
  }
  return loaded;
}
