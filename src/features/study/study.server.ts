import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import {
  addAllCards as addAllCardsRecord,
  addCards as addCardsRecord,
  removeCards as removeCardsRecord,
} from '@/server/cards/cards';
import { db } from '@/server/db/client';
import { recordListen } from '@/server/study/listen';
import { changePhase } from '@/server/study/phase-change';
import { readStudyText } from '@/server/study/study';
import { recordStudySession } from '@/server/study/study-session';
import {
  cardSentenceInput,
  cardVariantInput,
  changePhaseInput,
  recordListenInput,
  recordStudySessionInput,
  removeCardsInput,
  studyTextInput,
} from './schemas';

export const getStudyText = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(studyTextInput)
  .handler(({ context, data }) => readStudyText(db, context.userId, data.id));

export const recordStudyListen = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordListenInput)
  .handler(({ context, data }) => recordListen(db, context.userId, data));

export const changeStudyPhase = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(changePhaseInput)
  .handler(({ context, data }) => changePhase(db, context.userId, data));

export const recordStudySessionBeat = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recordStudySessionInput)
  .handler(({ context, data }) => recordStudySession(db, context.userId, data));

export const addCards = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(cardSentenceInput)
  .handler(({ context, data }) => addCardsRecord(db, context.userId, data.sentenceId));

export const removeCards = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(removeCardsInput)
  .handler(({ context, data }) => removeCardsRecord(db, context.userId, data.sentenceId, data.confirmed));

export const addAllCards = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(cardVariantInput)
  .handler(({ context, data }) => addAllCardsRecord(db, context.userId, data.variantId));
