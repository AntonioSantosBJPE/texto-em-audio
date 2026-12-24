import { createServerFn } from '@tanstack/react-start';
import { authed } from '@/server/auth/middleware';
import {
  addAllCards as addAllCardsRecord,
  addCards as addCardsRecord,
  removeCards as removeCardsRecord,
} from '@/server/cards/cards';
import { db } from '@/server/db/client';
import { cardSentenceInput, cardVariantInput, removeCardsInput } from './schemas';

// Fora do `study.server`, que o layout importa: assim estas chamadas só chegam à tela que cria cards.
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
