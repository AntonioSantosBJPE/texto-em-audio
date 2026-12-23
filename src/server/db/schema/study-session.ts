import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';
import { textTable, textVariant } from './texts';

// Evento do estudo (arquitetura §2, §5), com a exceção da sessão aberta: `ended_at` e `active_seconds` só sobem, pela
// batida do aparelho. `text_id` não cascateia: texto com sessão não se apaga (o servidor confere e o banco também
// recusa). A variante some na edição sem levar a sessão junto, por isso `variant_id` pode ficar vazio.
export const studySession = pgTable(
  'study_session',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // Vazio só no modo `cards`: a revisão mistura textos (arquitetura §2).
    textId: uuid('text_id').references(() => textTable.id),
    variantId: uuid('variant_id').references(() => textVariant.id, { onDelete: 'set null' }),
    mode: text('mode').notNull(),
    // Horários do aparelho: o primeiro e o último instante ativo. `received_at` é o do servidor, da primeira batida.
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    activeSeconds: integer('active_seconds').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_session_user_id_started_at_idx').on(table.userId, table.startedAt),
    index('study_session_text_id_idx').on(table.textId),
    check('study_session_mode_check', sql`${table.mode} in ('unravel', 'practice', 'master', 'playlist', 'cards')`),
    check('study_session_cards_text_check', sql`(${table.mode} = 'cards') = (${table.textId} is null)`),
    check('study_session_cards_variant_check', sql`${table.mode} <> 'cards' or ${table.variantId} is null`),
    check('study_session_active_seconds_check', sql`${table.activeSeconds} >= 0`),
    check('study_session_ended_after_started_check', sql`${table.endedAt} >= ${table.startedAt}`),
  ],
);
