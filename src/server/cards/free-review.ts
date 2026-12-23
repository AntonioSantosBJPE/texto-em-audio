import { isCardReady } from '@/domain/cards';
import type { FreeDeck, FreeReviewAnswer, RecordFreeReviewResult } from '@/domain/review-queue';
import { cardReview } from '../db/schema';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { readCandidates, receiveAnswer } from './review';

// Estudo livre (spec 2.1c, D4 a D8): todo card pronto, de tipo ligado, dos textos pedidos e não arquivados, vencido ou
// não. Número que não é de um texto do usuário não traz nada. Sem limite do dia e sem o bloqueio do irmão.
export async function readFreeDeck(db: Executor, userId: string, numbers: readonly number[]): Promise<FreeDeck> {
  const settings = await readSettings(db, userId);
  const wanted = new Set(numbers);
  const all = await readCandidates(db, userId);
  const cards = all.filter(
    (item) =>
      wanted.has(item.textNumber) &&
      !item.archived &&
      (item.kind === 'listening' ? settings.listeningCards : settings.readingCards) &&
      isCardReady(item.kind, item),
  );
  return { status: 'ok', cards };
}

// Uma resposta do estudo livre: evento sem rodada. Nada em `card` muda (D6).
export async function recordFreeReview(
  db: Executor,
  userId: string,
  input: FreeReviewAnswer,
  now: Date = new Date(),
): Promise<RecordFreeReviewResult> {
  const received = { ...input, round: null };
  const result = await receiveAnswer<RecordFreeReviewResult>(db, userId, received, now, async (tx, found) => {
    await tx
      .insert(cardReview)
      .values({
        id: input.id,
        userId,
        rating: input.rating,
        round: null,
        cardId: found.card.id,
        textId: found.textId,
        kind: found.card.kind,
        reviewedAt: new Date(input.reviewedAt),
      })
      .onConflictDoNothing();
    return { status: 'recorded' };
  });
  // ID que já é de outra conta: a fila livre não tem o que fazer com ele além de soltar.
  return result.status === 'discarded' ? { status: 'recorded' } : { status: result.status };
}
