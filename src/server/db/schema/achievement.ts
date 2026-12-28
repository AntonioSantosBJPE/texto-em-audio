import { date, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';

// Carimbo ganho (spec 3.2, D12): só se acrescenta, e só `seen_at` muda. Sem CHECK na chave: a lista fechada é do domínio.
export const achievement = pgTable(
  'achievement',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    // O dia do marco, no fuso da primeira conferência (D11).
    earnedOn: date('earned_on', { mode: 'string' }).notNull(),
    // Quando a janela do carimbo novo apareceu (D14).
    seenAt: timestamp('seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique('achievement_user_id_key_unique').on(table.userId, table.key)],
);
