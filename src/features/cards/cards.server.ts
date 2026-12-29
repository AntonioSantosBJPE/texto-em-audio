import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { readCardStats } from '@/server/cards/card-stats';
import { readFreeDeck, recordFreeReview as recordFreeReviewRecord } from '@/server/cards/free-review';
import { readHardCount, readHardSentences, readHardTraining } from '@/server/cards/hard-sentences';
import { readReviewDeck, recordReview as recordReviewRecord } from '@/server/cards/review';
import { undoReview as undoReviewRecord } from '@/server/cards/undo';
import { db } from '@/server/db/client';
import {
  freeDeckInput,
  hardTrainingInput,
  recordFreeReviewInput,
  recordReviewInput,
  reviewDeckInput,
  undoReviewInput,
} from './schemas';

export const getReviewDeck = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(reviewDeckInput)
  .handler(({ context }) => readReviewDeck(db, context.userId));

export const recordReview = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordReviewInput)
  .handler(({ context, data }) => recordReviewRecord(db, context.userId, data));

// Um só para a revisão e o estudo livre (`round` vazio).
export const undoReview = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(undoReviewInput)
  .handler(({ context, data }) => undoReviewRecord(db, context.userId, data));

// POST, embora só leia: com centenas de números, o GET leva a lista na URL e o servidor recusa (431).
export const getFreeDeck = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(freeDeckInput)
  .handler(({ context, data }) => readFreeDeck(db, context.userId, data.numbers));

export const recordFreeReview = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordFreeReviewInput)
  .handler(({ context, data }) => recordFreeReviewRecord(db, context.userId, data));

export const getCardStats = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readCardStats(db, context.userId));

export const getHardSentences = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readHardSentences(db, context.userId));

export const getHardCount = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(({ context }) => readHardCount(db, context.userId));

// POST pelo mesmo motivo do `getFreeDeck`.
export const getHardTraining = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(hardTrainingInput)
  .handler(({ context, data }) => readHardTraining(db, context.userId, data));
