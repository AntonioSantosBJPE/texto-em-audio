import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { newId } from '@/shared/lib/id';
import { card, cardReviewCounted, sentence, textTable, textVariant } from '../db/schema';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

const KINDS = ['listening', 'reading'] as const;

export type AddCardsResult = { status: 'ok' } | { status: 'not-found' };
export type RemoveCardsResult = { status: 'ok' } | { status: 'has_reviews' };
export type AddAllCardsResult = { status: 'ok'; sentenceIds: string[] } | { status: 'not-found' };

// O que já existe fica como está: repetir (clique duplo, outra aba) não duplica nem dá erro.
async function insertCards(db: Executor, userId: string, sentenceIds: readonly string[]) {
  if (sentenceIds.length === 0) return;
  await db
    .insert(card)
    .values(sentenceIds.flatMap((sentenceId) => KINDS.map((kind) => ({ id: newId(), userId, sentenceId, kind }))))
    .onConflictDoNothing();
}

// As três rodam sob a trava do usuário, a mesma do Salvar e do apagar: adicionar nunca se intercala com a exclusão de
// frases. Frase que não existe e de outro usuário dão o mesmo resultado.
export async function addCards(db: Executor, userId: string, sentenceId: string): Promise<AddCardsResult> {
  return await db.transaction(async (tx): Promise<AddCardsResult> => {
    await lockUser(tx, userId);
    const [owned] = await tx
      .select({ id: sentence.id })
      .from(sentence)
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .innerJoin(textTable, eq(textTable.id, textVariant.textId))
      .where(and(eq(sentence.id, sentenceId), eq(textTable.userId, userId)));
    if (!owned) return { status: 'not-found' };
    await insertCards(tx, userId, [owned.id]);
    return { status: 'ok' };
  });
}

// O que já saiu, o alheio e a frase sumida respondem `ok`, sem dizer se existem. Card com resposta só sai confirmado
// (spec 2.1a, D3); as respostas ficam.
export async function removeCards(
  db: Executor,
  userId: string,
  sentenceId: string,
  confirmed = false,
): Promise<RemoveCardsResult> {
  return await db.transaction(async (tx): Promise<RemoveCardsResult> => {
    await lockUser(tx, userId);
    const mine = and(eq(card.userId, userId), eq(card.sentenceId, sentenceId));
    if (!confirmed) {
      const [answered] = await tx
        .select({ id: cardReviewCounted.id })
        .from(cardReviewCounted)
        .innerJoin(card, eq(card.id, cardReviewCounted.cardId))
        // Só estudo livre (sem rodada) não segura o card (spec 2.1c, D17).
        .where(and(mine, isNotNull(cardReviewCounted.round)))
        .limit(1);
      if (answered) return { status: 'has_reviews' };
    }
    await tx.delete(card).where(mine);
    return { status: 'ok' };
  });
}

// Todas as frases da variante; `sentenceIds` são as que agora estão nos cards.
export async function addAllCards(db: Executor, userId: string, variantId: string): Promise<AddAllCardsResult> {
  return await db.transaction(async (tx): Promise<AddAllCardsResult> => {
    await lockUser(tx, userId);
    const [owned] = await tx
      .select({ id: textVariant.id })
      .from(textVariant)
      .innerJoin(textTable, eq(textTable.id, textVariant.textId))
      .where(and(eq(textVariant.id, variantId), eq(textTable.userId, userId)));
    if (!owned) return { status: 'not-found' };
    const rows = await tx
      .select({ id: sentence.id })
      .from(sentence)
      .where(eq(sentence.variantId, owned.id))
      .orderBy(asc(sentence.position));
    const sentenceIds = rows.map((row) => row.id);
    await insertCards(tx, userId, sentenceIds);
    return { status: 'ok', sentenceIds };
  });
}
