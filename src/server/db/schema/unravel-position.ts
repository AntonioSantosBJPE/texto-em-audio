import { index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';
import { sentence, textVariant } from './texts';

// Última frase vista no Desvendar, uma linha por variante (arquitetura §2). Não é evento: some com a variante e não impede
// apagar o texto. `sentence_id` vazio é o fim do texto (ou a frase apagada); o `seen_at` fica, para um envio atrasado não
// trazer de volta uma posição antiga.
export const unravelPosition = pgTable(
  'unravel_position',
  {
    variantId: uuid('variant_id')
      .primaryKey()
      .references(() => textVariant.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sentenceId: uuid('sentence_id').references(() => sentence.id, { onDelete: 'set null' }),
    // Horário do aparelho.
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('unravel_position_sentence_id_idx').on(table.sentenceId)],
);
