import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import { readReviewDeck, recordReview as recordReviewRecord } from '@/server/cards/review';
import { db } from '@/server/db/client';
import { recordReviewInput, reviewDeckInput } from './schemas';

export const getReviewDeck = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(reviewDeckInput)
  .handler(({ context }) => readReviewDeck(db, context.userId));

export const recordReview = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordReviewInput)
  .handler(({ context, data }) => recordReviewRecord(db, context.userId, data));
