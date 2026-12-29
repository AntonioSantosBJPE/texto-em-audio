// Tags, textos por fase e o "já houve algum estudo" (spec 3.1, D10, D15 e D19).
import { sql } from 'drizzle-orm';
import { PHASES, type Phase } from '@/domain/texts';
import { cardReviewCounted, listen, studySession, tag, textTable, textTag } from '../db/schema';
import type { Executor } from '../texts/texts';
import { taggedTexts } from './days';

// Da que tem mais textos para a que tem menos (D15).
export async function readProgressTags(db: Executor, userId: string): Promise<{ name: string; texts: number }[]> {
  const { rows } = await db.execute<{ name: string; texts: number }>(sql`
    select ${tag.name} as name, count(*)::int as texts
    from ${tag}
    inner join ${textTag} on ${textTag.tagId} = ${tag.id}
    inner join ${textTable} on ${textTable.id} = ${textTag.textId} and ${textTable.userId} = ${userId}
    where ${tag.userId} = ${userId}
    group by 1 order by 2 desc, 1
  `);
  return rows;
}

// Situação de hoje: arquivado só conta se estiver concluído (D10).
export async function readPhaseCounts(
  db: Executor,
  userId: string,
  name: string | null,
): Promise<Record<Phase, number>> {
  const { rows } = await db.execute<{ phase: string; total: number }>(sql`
    select ${textTable.phase} as phase, count(*)::int as total
    from ${textTable}
    where ${textTable.userId} = ${userId} and (${textTable.archivedAt} is null or ${textTable.phase} = 'done')
      ${name === null ? sql`` : sql`and ${textTable.id} in ${taggedTexts(userId, name)}`}
    group by 1
  `);
  const counts: Record<Phase, number> = { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 0 };
  for (const row of rows) {
    const phase = PHASES.find((candidate) => candidate === row.phase);
    if (phase === undefined) throw new Error('Fase desconhecida em text');
    counts[phase] = row.total;
  }
  return counts;
}

// Da conta inteira, qualquer que seja a tag (D19).
export async function readHasActivity(db: Executor, userId: string): Promise<boolean> {
  const { rows } = await db.execute<{ found: boolean }>(sql`
    select exists (select 1 from ${studySession} where ${studySession.userId} = ${userId})
      or exists (select 1 from ${listen} where ${listen.userId} = ${userId})
      or exists (select 1 from ${cardReviewCounted} where ${cardReviewCounted.userId} = ${userId}) as found
  `);
  return rows[0]?.found === true;
}
