import { type DeckCard, isLearningState } from '@/domain/review-queue';
import { previewReview, type ReviewRating, type ScheduledReview } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { getReviewQueue } from '@/shared/review/review-queue';
import { type CardRules, useCardRun } from './use-card-run';

export type Preview = Record<ReviewRating, ScheduledReview>;

const RULES: CardRules<Preview, ReviewRating> = {
  // O horário da resposta é o da revelação: os intervalos nos botões são os que serão gravados.
  reveal: (card) => previewReview(card, new Date().toISOString()),
  answer: (card, preview, rating) => {
    const { at, next } = preview[rating];
    const stored = getReviewQueue()?.put({
      id: newId(),
      cardId: card.cardId,
      sentenceId: card.sentenceId,
      textId: card.textId,
      kind: card.kind,
      rating,
      round: card.reps,
      reviewedAt: at,
      previousReviewAt: card.lastReviewAt,
      next,
    });
    if (!stored) return { stored: false };
    return { stored: true, again: isLearningState(next.state) ? { ...card, ...next } : null };
  },
};

export const useReviewSession = (initial: DeckCard[]) => useCardRun(initial, RULES);
