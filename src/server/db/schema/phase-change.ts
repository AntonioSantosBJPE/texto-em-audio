import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth';
import { textTable } from './texts';

// Evento imutável (arquitetura §2, §5), como `listen`: `text_id` não cascateia, então texto com mudança de fase não se
// apaga (o servidor confere e o banco também recusa). A avaliação fica vazia exatamente em `new → unraveling` (D12).
export const phaseChange = pgTable(
  'phase_change',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    textId: uuid('text_id')
      .notNull()
      .references(() => textTable.id),
    fromPhase: text('from_phase').notNull(),
    toPhase: text('to_phase').notNull(),
    selfAssessment: smallint('self_assessment'),
    // Horário do aparelho; `received_at` é o do servidor.
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('phase_change_user_id_text_id_idx').on(table.userId, table.textId),
    index('phase_change_text_id_idx').on(table.textId),
    check(
      'phase_change_from_phase_check',
      sql`${table.fromPhase} in ('new', 'unraveling', 'practicing', 'mastering', 'done')`,
    ),
    check(
      'phase_change_to_phase_check',
      sql`${table.toPhase} in ('new', 'unraveling', 'practicing', 'mastering', 'done')`,
    ),
    check('phase_change_self_assessment_check', sql`${table.selfAssessment} in (60, 80, 95)`),
    check('phase_change_different_check', sql`${table.fromPhase} <> ${table.toPhase}`),
    check('phase_change_not_to_new_check', sql`${table.toPhase} <> 'new'`),
    check(
      'phase_change_assessment_rule_check',
      sql`((${table.fromPhase} = 'new' and ${table.toPhase} = 'unraveling') = (${table.selfAssessment} is null))`,
    ),
  ],
);
