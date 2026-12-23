// Quando há o que rever de novo. Fora de `review-queue`, que a tela importa: isto é só do servidor, e traz o calendário.
import { isCardReady } from './cards';
import { buildReviewQueue, dueMs, type NextReview, type QueueCandidate, type ReviewLimits } from './review-queue';
import type { Timezone } from './timezones';
import { type DayWindow, dayWindow } from './today';

const DAY_MS = 86_400_000;

// Quando há o que rever de novo, a partir de amanhã; `null` se nada está marcado.
export function findNextReview(
  candidates: readonly QueueCandidate[],
  window: DayWindow,
  timezone: Timezone,
  limits: ReviewLimits,
): NextReview | null {
  const tomorrow = dayWindow(window.endMs, timezone);
  const queueTomorrow = buildReviewQueue(candidates, [], tomorrow, { limits });
  if (queueTomorrow.cards.length > 0) return { inDays: 1, count: queueTomorrow.cards.length };
  const later = candidates
    .filter((card) => !card.archived && isCardReady(card.kind, card) && card.reps > 0 && dueMs(card) >= tomorrow.endMs)
    .map(dueMs);
  if (later.length === 0) return null;
  const day = dayWindow(Math.min(...later), timezone);
  return {
    inDays: Math.round((Date.parse(day.day) - Date.parse(window.day)) / DAY_MS),
    count: buildReviewQueue(candidates, [], day, { limits }).cards.length,
  };
}
