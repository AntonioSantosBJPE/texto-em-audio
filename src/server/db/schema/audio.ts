import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';

export const AUDIO_STATUSES = ['pending', 'ready'] as const;

// Um arquivo de áudio do usuário. Nasce `pending` ao pedir a URL de envio; `ready` quando a confirmação confere o
// arquivo no storage (duração e onda só chegam aí). A ligação com a variante fica em `text_variant.audio_file_id`.
export const audioFile = pgTable(
  'audio_file',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // `audio/<user_id>/<id>.<ext>`: imutável, trocar o áudio gera outro arquivo.
    storageKey: text('storage_key').notNull().unique(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    durationMs: integer('duration_ms'),
    status: text('status').notNull().default('pending'),
    // Cerca de 1.000 inteiros de 0 a 100.
    peaks: jsonb('peaks').$type<number[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audio_file_user_id_status_idx').on(table.userId, table.status),
    check('audio_file_status_check', sql`${table.status} in ('pending', 'ready')`),
    check(
      'audio_file_ready_check',
      sql`${table.status} <> 'ready' or (${table.durationMs} is not null and ${table.peaks} is not null)`,
    ),
    check('audio_file_size_check', sql`${table.sizeBytes} > 0 and ${table.sizeBytes} <= 52428800`),
    check('audio_file_duration_check', sql`${table.durationMs} is null or ${table.durationMs} > 0`),
    check('audio_file_name_check', sql`char_length(${table.fileName}) between 1 and 255`),
  ],
);
