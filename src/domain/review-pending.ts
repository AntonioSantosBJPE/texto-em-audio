// Fora de `review-queue.ts`: só as telas dos cards descontam o que espera envio, e aquele módulo vai na primeira visita.
import type { PendingFact, PendingUndo, QueueCandidate, ReviewFact } from './review-queue';
import { effectiveReviewTime } from './review-time';

// O card ainda como a resposta desfeita o deixou: o horário comparado é o efetivo, com o piso da 2.1b.
function undoneBy(card: QueueCandidate, item: PendingUndo): boolean {
  if (card.cardId !== item.cardId || card.reps !== item.round + 1 || card.lastReviewAt === null) return false;
  const at = effectiveReviewTime(item.reviewedAt, {
    createdAt: card.createdAt,
    lastReviewAt: item.previous.lastReviewAt,
  });
  return Date.parse(card.lastReviewAt) === Date.parse(at);
}

// O que o aparelho já respondeu entra na leitura do servidor antes da conta: vira resposta do dia (gasta o limite e segura
// o irmão, em qualquer escopo) e leva o card ao estado novo. A mesma resposta, já gravada ou repetida, conta uma vez.
export function withPending<T extends QueueCandidate>(
  pool: readonly T[],
  facts: readonly ReviewFact[],
  pending: readonly PendingFact[],
  undone: readonly PendingUndo[] = [],
): { pool: T[]; facts: ReviewFact[] } {
  const gone = new Set(undone.map((item) => item.answerId));
  const known = new Map(facts.filter((fact) => !gone.has(fact.id)).map((fact) => [fact.id, fact]));
  const latest = new Map<string, PendingFact>();
  for (const item of pending) {
    if (gone.has(item.id)) continue;
    if (item.round >= (latest.get(item.cardId)?.round ?? 0)) latest.set(item.cardId, item);
    const { id, cardId, sentenceId, round, reviewedAt } = item;
    if (!known.has(id)) known.set(id, { id, cardId, sentenceId, round, reviewedAt });
  }
  return {
    pool: pool.map((read) => {
      const reverted = undone.find((entry) => undoneBy(read, entry));
      const card = reverted === undefined ? read : { ...read, ...reverted.previous };
      const item = latest.get(card.cardId);
      // `round` atrás de `reps`: o servidor já tem esta resposta.
      return item === undefined || item.round < card.reps ? card : { ...card, ...item.next };
    }),
    facts: [...known.values()],
  };
}
