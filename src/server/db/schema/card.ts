import { isNull, sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { CardState } from '@/domain/review-schedule';
import { user } from './auth';
import { sentence, textTable } from './texts';

// Os cards de uma frase (spec 2.1a). Frase, variante ou texto que sai leva os cards pela cascata. O estado do FSRS (2.1b)
// é o que `domain/review-schedule` calcula; card novo tem `reps` zero e nenhuma data.
export const card = pgTable(
  'card',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sentenceId: uuid('sentence_id')
      .notNull()
      .references(() => sentence.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }),
    lastReviewAt: timestamp('last_review_at', { withTimezone: true }),
    stability: doublePrecision('stability').default(0).notNull(),
    difficulty: doublePrecision('difficulty').default(0).notNull(),
    state: smallint('state').default(0).notNull(),
    learningStep: smallint('learning_step').default(0).notNull(),
    scheduledDays: integer('scheduled_days').default(0).notNull(),
    reps: integer('reps').default(0).notNull(),
    lapses: integer('lapses').default(0).notNull(),
  },
  (table) => [
    unique('card_sentence_id_kind_unique').on(table.sentenceId, table.kind),
    index('card_user_id_idx').on(table.userId),
    check('card_kind_check', sql`${table.kind} in ('listening', 'reading')`),
    index('card_user_id_due_at_idx').on(table.userId, table.dueAt),
    check(
      'card_schedule_check',
      sql`(${table.reps} = 0) = (${table.dueAt} is null) and (${table.reps} = 0) = (${table.lastReviewAt} is null)`,
    ),
  ],
);

// Evento imutável (arquitetura §2, §5), com o ID do aparelho. A resposta fica quando o card sai (`card_id` esvazia), e
// `text_id` não cascateia: texto com resposta não se apaga. `round` é o `reps` do card quando foi mostrado: a mesma rodada
// conta uma vez (spec 2.1b, D9).
// Resposta desfeita (spec 4.5, D1) fica, marcada em `undone_at`; contas leem a view `card_review_counted`.
export const cardReview = pgTable(
  'card_review',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id').references(() => card.id, { onDelete: 'set null' }),
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id),
    kind: text('kind').notNull(),
    rating: smallint('rating').notNull(),
    // Vazio fica para o estudo livre (2.1c), que não colide.
    round: integer('round'),
    // Horário do aparelho, com o piso do agendamento; `received_at` é o do servidor.
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    undoneAt: timestamp('undone_at', { withTimezone: true }),
    // O agendamento do card antes da resposta, que só o desfazer lê. Vazio no estudo livre e nas linhas antigas.
    previousState: jsonb('previous_state').$type<CardState>(),
  },
  (table) => [
    uniqueIndex('card_review_card_id_round_unique').on(table.cardId, table.round).where(sql`${table.undoneAt} is null`),
    // A cascata do card e o `removeCards` procuram também as desfeitas, que o índice parcial não tem.
    index('card_review_card_id_idx').on(table.cardId),
    index('card_review_user_id_reviewed_at_idx').on(table.userId, table.reviewedAt),
    index('card_review_text_id_idx').on(table.textId),
    check('card_review_kind_check', sql`${table.kind} in ('listening', 'reading')`),
    check('card_review_rating_check', sql`${table.rating} between 1 and 4`),
    check('card_review_previous_state_check', sql`${table.round} is not null or ${table.previousState} is null`),
  ],
);

// As respostas que contam: toda conta lê daqui. A tabela fica para gravar, deduplicar e "tem histórico".
export const cardReviewCounted = pgView('card_review_counted').as((qb) =>
  qb.select().from(cardReview).where(isNull(cardReview.undoneAt)),
);
