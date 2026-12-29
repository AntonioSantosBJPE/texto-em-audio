import { type DeckCard, isLearningState } from '@/domain/review-queue';
import { previewReview, type ReviewRating, type ScheduledReview } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { getReviewQueue } from '@/shared/review/review-queue';
import type { HeldSession, SessionInfo } from './held-session';
import { type CardRules, useCardRun } from './use-card-run';

export type Preview = Record<ReviewRating, ScheduledReview>;

const RULES: CardRules<Preview, ReviewRating> = {
  // O horário da resposta é o da revelação: os intervalos nos botões são os que serão gravados.
  reveal: (card) => previewReview(card, new Date().toISOString()),
  answer: (card, preview, rating) => {
    const { at, next } = preview[rating];
    const { cardId, sentenceId, textId, kind, reps: round } = card;
    const id = newId();
    const answered = { cardId, sentenceId, textId, kind, rating, round, reviewedAt: at };
    const stored = getReviewQueue()?.put({ ...answered, id, previousReviewAt: card.lastReviewAt, next });
    if (!stored) return { stored: false };
    const { dueAt, lastReviewAt, stability, difficulty, state, learningStep, scheduledDays, lapses } = card;
    const previous = {
      dueAt,
      lastReviewAt,
      stability,
      difficulty,
      state,
      learningStep,
      scheduledDays,
      reps: round,
      lapses,
    };
    return {
      stored: true,
      again: isLearningState(next.state) ? { ...card, ...next } : null,
      undo: () =>
        getReviewQueue()?.put({ ...answered, id: newId(), undo: id, undoneAt: new Date().toISOString(), previous }) ??
        false,
    };
  },
};

export const useReviewSession = (
  initial: DeckCard[],
  info: SessionInfo,
  held: HeldSession<Preview, ReviewRating> | null,
) => useCardRun(initial, RULES, info, held);
