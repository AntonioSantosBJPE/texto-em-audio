import { sql } from 'drizzle-orm';
import { boolean, check, doublePrecision, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';

// Sem linha, valem os padrões do domínio; a linha nasce no primeiro salvamento.
export const userSettings = pgTable(
  'user_settings',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    defaultTextLanguage: text('default_text_language').notNull().default('en'),
    defaultTranslationLanguage: text('default_translation_language').notNull().default('pt-BR'),
    dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(20),
    markOffsetMs: integer('mark_offset_ms').notNull().default(150),
    // Velocidade com que o Praticar abre (spec 1.7, D10); 0,5, 0,75, 0,9, 1 ou 1,25.
    defaultPlaybackRate: doublePrecision('default_playback_rate').notNull().default(1),
    // Fuso do dia de estudo (spec 1.9, D9): os quatro do Brasil, por nome IANA.
    timezone: text('timezone').notNull().default('America/Recife'),
    // Cards (spec 2.1c, D9, D10 e D12).
    newCardsPerDay: integer('new_cards_per_day').notNull().default(20),
    reviewsPerDay: integer('reviews_per_day').notNull().default(200),
    newCardOrder: text('new_card_order').notNull().default('mixed'),
    listeningCards: boolean('listening_cards').notNull().default(true),
    readingCards: boolean('reading_cards').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    check(
      'user_settings_mark_offset_check',
      sql`${table.markOffsetMs} between 0 and 500 and ${table.markOffsetMs} % 25 = 0`,
    ),
    check(
      'user_settings_timezone_check',
      sql`${table.timezone} in ('America/Noronha', 'America/Recife', 'America/Manaus', 'America/Rio_Branco')`,
    ),
    check('user_settings_playback_rate_check', sql`${table.defaultPlaybackRate} in (0.5, 0.75, 0.9, 1, 1.25)`),
    check(
      'user_settings_new_cards_check',
      sql`${table.newCardsPerDay} between 0 and 100 and ${table.newCardsPerDay} % 5 = 0`,
    ),
    check(
      'user_settings_reviews_check',
      sql`${table.reviewsPerDay} between 25 and 1000 and ${table.reviewsPerDay} % 25 = 0`,
    ),
    check('user_settings_new_card_order_check', sql`${table.newCardOrder} in ('mixed', 'last')`),
    check('user_settings_card_types_check', sql`${table.listeningCards} or ${table.readingCards}`),
  ],
);

// Evento imutável: cada dia é julgado pela meta que valia no fim dele (arquitetura §2).
export const dailyGoalChange = pgTable(
  'daily_goal_change',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    fromMinutes: integer('from_minutes').notNull(),
    toMinutes: integer('to_minutes').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('daily_goal_change_user_id_changed_at_idx').on(table.userId, table.changedAt)],
);
