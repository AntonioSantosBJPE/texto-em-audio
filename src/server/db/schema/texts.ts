import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { audioFile } from './audio';
import { user } from './auth';
import { normalizeSql } from './search-normalize';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
};

export const textTable = pgTable(
  'text',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // Sequencial por usuário, dado na criação (sob trava do usuário) e nunca alterado.
    number: integer('number').notNull(),
    // Sobe 1 a cada salvamento; o servidor recusa salvar sobre uma versão que não é a atual.
    revision: integer('revision').notNull().default(1),
    title: text('title').notNull(),
    sourceUrl: text('source_url'),
    language: text('language').notNull(),
    translationLanguage: text('translation_language').notNull(),
    phase: text('phase').notNull().default('new'),
    notes: text('notes').notNull().default(''),
    // Arquivado some da lista e da busca; salvar não muda.
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    // Título normalizado para a busca (ver search-normalize.ts); o Postgres mantém.
    titleSearch: text('title_search').generatedAlwaysAs(normalizeSql(sql`title`)),
    // Quando as palavras do texto foram extraídas (spec 2.2, D3); vazio só em texto de antes, que a carga preenche.
    wordsSyncedAt: timestamp('words_synced_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique('text_user_id_number_unique').on(table.userId, table.number),
    index('text_title_search_trgm_idx').using('gin', table.titleSearch.op('gin_trgm_ops')),
  ],
);

export const tag = pgTable(
  'tag',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
  },
  (table) => [unique('tag_user_id_name_unique').on(table.userId, table.name)],
);

export const textTag = pgTable(
  'text_tag',
  {
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tag.id, { onDelete: 'cascade' }),
    // Mantém a ordem em que as tags foram escolhidas.
    position: integer('position').notNull(),
  },
  (table) => [primaryKey({ columns: [table.textId, table.tagId] }), index('text_tag_tag_id_idx').on(table.tagId)],
);

export const textVariant = pgTable(
  'text_variant',
  {
    id: uuid('id').primaryKey(),
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id, { onDelete: 'cascade' }),
    label: text('label').notNull().default(''),
    position: integer('position').notNull(),
    // Opcional; soltar o áudio (apagar o registro) deixa a variante sem áudio.
    audioFileId: uuid('audio_file_id').references(() => audioFile.id, { onDelete: 'set null' }),
    // Tradução da variante inteira, em texto puro; vazia até a pessoa escrever.
    fullTranslation: text('full_translation').notNull().default(''),
    ...timestamps,
  },
  (table) => [index('text_variant_text_id_position_idx').on(table.textId, table.position)],
);

export const sentence = pgTable(
  'sentence',
  {
    id: uuid('id').primaryKey(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => textVariant.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    original: text('original').notNull(),
    endsParagraph: boolean('ends_paragraph').notNull().default(false),
    // Uma linha só; a nota guarda as quebras. As duas vazias por padrão.
    translation: text('translation').notNull().default(''),
    note: text('note').notNull().default(''),
    // Fim e início da frase no áudio da variante (spec 1.5): vazios ou preenchidos juntos. O fim de uma é o início da
    // seguinte, mas só se guarda o que a tela mostra, frase a frase.
    startMs: integer('start_ms'),
    endMs: integer('end_ms'),
    originalSearch: text('original_search').generatedAlwaysAs(normalizeSql(sql`original`)),
    ...timestamps,
  },
  (table) => [
    index('sentence_variant_id_position_idx').on(table.variantId, table.position),
    index('sentence_original_search_trgm_idx').using('gin', table.originalSearch.op('gin_trgm_ops')),
    check(
      'sentence_timing_check',
      sql`(${table.startMs} is null) = (${table.endMs} is null) and (${table.startMs} is null or (${table.startMs} >= 0 and ${table.startMs} < ${table.endMs}))`,
    ),
  ],
);
