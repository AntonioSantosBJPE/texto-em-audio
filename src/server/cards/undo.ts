import { and, eq } from 'drizzle-orm';
import type { ReviewAnswer } from '@/domain/review-queue';
import { card, cardReview, textTable } from '../db/schema';
import { lockUser } from '../texts/lock';
import type { Executor } from '../texts/texts';

// A resposta a desfazer, como saiu do aparelho; sem rodada no estudo livre.
export type UndoReviewAnswer = Omit<ReviewAnswer, 'round' | 'previousReviewAt'> & { round: number | null };

// Nunca recusa a resposta em si: o item não pode travar a fila do aparelho.
export type UndoReviewResult = { status: 'recorded' | 'wrong_account' };

const RECORDED: UndoReviewResult = { status: 'recorded' };

// Desfaz a resposta (spec 4.5, D1, D4 e D5), sob a mesma trava do responder e do tirar card.
export async function undoReview(
  db: Executor,
  userId: string,
  input: UndoReviewAnswer,
  now: Date = new Date(),
): Promise<UndoReviewResult> {
  if (input.userId !== userId) return { status: 'wrong_account' };
  return await db.transaction(async (tx): Promise<UndoReviewResult> => {
    await lockUser(tx, userId);
    const [known] = await tx
      .select()
      .from(cardReview)
      .where(and(eq(cardReview.id, input.id), eq(cardReview.userId, userId)));
    if (!known) {
      await insertUndone(tx, userId, input, now);
      return RECORDED;
    }
    if (known.undoneAt !== null) return RECORDED;
    if (known.round !== null && known.cardId !== null) {
      const [current] = await tx
        .select()
        .from(card)
        .where(and(eq(card.id, known.cardId), eq(card.userId, userId)));
      if (current) {
        const before = known.previousState;
        const isLast =
          current.reps === known.round + 1 && current.lastReviewAt?.getTime() === known.reviewedAt.getTime();
        // Há resposta depois (D5), ou a linha é anterior ao desfazer: nada muda, nem a marca.
        if (!isLast || before === null) return RECORDED;
        await tx
          .update(card)
          .set({
            ...before,
            dueAt: before.dueAt === null ? null : new Date(before.dueAt),
            lastReviewAt: before.lastReviewAt === null ? null : new Date(before.lastReviewAt),
          })
          .where(eq(card.id, current.id));
      }
    }
    await tx.update(cardReview).set({ undoneAt: now }).where(eq(cardReview.id, known.id));
    return RECORDED;
  });
}

// O desfazer chegou antes da resposta: ela entra já desfeita, e o reenvio acha o ID. O card não muda.
async function insertUndone(tx: Executor, userId: string, input: UndoReviewAnswer, now: Date): Promise<void> {
  const [owned] = await tx
    .select({ id: textTable.id })
    .from(textTable)
    .where(and(eq(textTable.id, input.textId), eq(textTable.userId, userId)));
  if (!owned) return;
  const [found] = await tx
    .select({ id: card.id })
    .from(card)
    .where(and(eq(card.id, input.cardId), eq(card.userId, userId)));
  await tx
    .insert(cardReview)
    .values({
      id: input.id,
      userId,
      cardId: found?.id ?? null,
      textId: owned.id,
      kind: input.kind,
      rating: input.rating,
      round: input.round,
      reviewedAt: new Date(input.reviewedAt),
      undoneAt: now,
    })
    // ID que já é de outra conta.
    .onConflictDoNothing();
}
