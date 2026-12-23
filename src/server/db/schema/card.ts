import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';
import { sentence } from './texts';

// Os cards de uma frase (spec 2.1a). Frase, variante ou texto que sai leva os cards pela cascata. O estado do FSRS entra
// na migração da 2.1b: card sem estado é card novo.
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
  },
  (table) => [
    unique('card_sentence_id_kind_unique').on(table.sentenceId, table.kind),
    index('card_user_id_idx').on(table.userId),
    check('card_kind_check', sql`${table.kind} in ('listening', 'reading')`),
  ],
);
