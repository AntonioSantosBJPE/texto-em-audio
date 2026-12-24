import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { sentence, textTable } from './texts';

const STATUSES = sql.raw("('new', 'learning', 'known', 'ignored')");

// O dicionário (spec 2.2): uma palavra por usuário, idioma e termo (D2).
export const word = pgTable(
  'word',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    language: text('language').notNull(),
    term: text('term').notNull(),
    // A forma agrupada espelha o status da base (D9).
    status: text('status').notNull().default('new'),
    baseWordId: uuid('base_word_id'),
    meaning: text('meaning').notNull().default(''),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    // As duas só existem para a chave estrangeira da base: quem é base não pode estar agrupado (um nível só).
    grouped: boolean('grouped').generatedAlwaysAs(sql`base_word_id is not null`),
    baseGrouped: boolean('base_grouped').generatedAlwaysAs(sql`false`),
  },
  (table) => [
    unique('word_user_id_language_term_unique').on(table.userId, table.language, table.term),
    unique('word_id_user_id_language_grouped_unique').on(table.id, table.userId, table.language, table.grouped),
    // Mesmo usuário, mesmo idioma e base sem base (D2, D9). Sem cascata: base com formas não se apaga.
    foreignKey({
      name: 'word_base_fk',
      columns: [table.baseWordId, table.userId, table.language, table.baseGrouped],
      foreignColumns: [table.id, table.userId, table.language, table.grouped],
    }),
    // Nas colunas da chave: só com a base, a conferência da chave ao apagar varria as palavras todas do usuário.
    index('word_base_idx').on(table.baseWordId, table.userId, table.language, table.baseGrouped),
    check('word_base_not_self_check', sql`${table.baseWordId} <> ${table.id}`),
    check('word_status_check', sql`${table.status} in ${STATUSES}`),
    check('word_meaning_check', sql`char_length(${table.meaning}) <= 200`),
    check('word_note_check', sql`char_length(${table.note}) <= 2000`),
  ],
);

// Onde a palavra aparece. Frases iguais no mesmo texto contam uma vez (D6): só a primeira tem linhas.
export const wordOccurrence = pgTable(
  'word_occurrence',
  {
    sentenceId: uuid('sentence_id')
      .notNull()
      .references(() => sentence.id, { onDelete: 'cascade' }),
    wordId: uuid('word_id')
      .notNull()
      .references(() => word.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id, { onDelete: 'cascade' }),
    times: integer('times').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sentenceId, table.wordId] }),
    index('word_occurrence_word_id_idx').on(table.wordId),
    index('word_occurrence_text_id_idx').on(table.textId),
  ],
);

// Histórico imutável (D8), com o ID do aparelho no primeiro evento de cada operação. As chaves para a palavra não
// cascateiam: o banco recusa apagar palavra com histórico (apagar o usuário leva tudo na mesma instrução).
export const wordStatusChange = pgTable(
  'word_status_change',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    wordId: uuid('word_id')
      .notNull()
      .references(() => word.id),
    kind: text('kind').notNull(),
    fromStatus: text('from_status').notNull(),
    toStatus: text('to_status').notNull(),
    // A base de quem se agrupou ou se separou; vazia na troca de status.
    baseWordId: uuid('base_word_id').references(() => word.id),
    source: text('source').notNull(),
    // Horário do aparelho, nunca anterior ao do evento anterior da palavra; `received_at` é o do servidor.
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('word_status_change_word_id_changed_at_idx').on(table.wordId, table.changedAt),
    index('word_status_change_user_id_changed_at_idx').on(table.userId, table.changedAt),
    index('word_status_change_base_word_id_idx').on(table.baseWordId),
    check('word_status_change_kind_check', sql`${table.kind} in ('status', 'group', 'ungroup')`),
    check('word_status_change_from_check', sql`${table.fromStatus} in ${STATUSES}`),
    check('word_status_change_to_check', sql`${table.toStatus} in ${STATUSES}`),
    check('word_status_change_base_check', sql`(${table.kind} = 'status') = (${table.baseWordId} is null)`),
    check('word_status_change_source_check', sql`${table.source} in ('triage', 'reading', 'words')`),
  ],
);
