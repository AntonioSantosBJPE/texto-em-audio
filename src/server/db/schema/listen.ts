import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';
import { textTable, textVariant } from './texts';

export const LISTEN_SOURCES = ['study', 'playlist'] as const;

// Evento imutável (arquitetura §2, §5): o ID vem do aparelho e a gravação ignora repetição. `text_id` não cascateia:
// texto com escuta não se apaga (o servidor confere e o banco também recusa). A variante some na edição sem levar a
// escuta junto, por isso `variant_id` pode ficar vazio.
export const listen = pgTable(
  'listen',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id),
    variantId: uuid('variant_id').references(() => textVariant.id, { onDelete: 'set null' }),
    // A fase do texto no momento da escuta.
    phase: text('phase').notNull(),
    source: text('source').notNull(),
    // Horário do aparelho; `received_at` é o do servidor.
    listenedAt: timestamp('listened_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('listen_user_id_text_id_idx').on(table.userId, table.textId),
    index('listen_text_id_idx').on(table.textId),
    check('listen_phase_check', sql`${table.phase} in ('new', 'unraveling', 'practicing', 'mastering', 'done')`),
    check('listen_source_check', sql`${table.source} in ('study', 'playlist')`),
  ],
);
