// O que o banco soma por dia (spec 3.1, design 2.1 e 2.2). `readStudyDays` e `readGoalHistory` também servem à 3.2.
// O fuso vai ao SQL, ao contrário da Hoje: o dia é calculado linha a linha, e em JavaScript só isso passaria do teto.
import { asc, eq, sql } from 'drizzle-orm';
import type { DayStats, GoalHistory } from '@/domain/progress/contract';
import type { Timezone } from '@/domain/timezones';
import { audioFile, dailyGoalChange, listen, studySession, tag, textTable, textTag, textVariant } from '../db/schema';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';

// Fuso: nome IANA da lista fechada com CHECK; vai como parâmetro.
export const localDaySql = (column: unknown, timezone: Timezone) =>
  sql`to_char(${column} at time zone ${timezone}, 'YYYY-MM-DD')`;

// O dia de um horário do aparelho: o relógio adiantado, na virada, entra em hoje; senão sairia dos totais.
export const studiedDaySql = (column: unknown, timezone: Timezone, today: string) =>
  sql`to_char(least((${column} at time zone ${timezone})::date, ${today}::date), 'YYYY-MM-DD')`;

// Os textos que têm a tag hoje (D15), para comparar com a coluna `text_id` de qualquer evento.
export const taggedTexts = (userId: string, name: string) => sql`(
  select ${textTag.textId} from ${textTag} inner join ${tag} on ${tag.id} = ${textTag.tagId}
  where ${tag.userId} = ${userId} and ${tag.name} = ${name}
)`;

const onlyTag = (column: unknown, userId: string, name: string | null) =>
  name === null ? sql`` : sql` and ${column} in ${taggedTexts(userId, name)}`;

// Segundos de estudo no dia em que a sessão começou (D3, D4). Com tag, a sessão de cards, sem texto, fica de fora (D17).
export async function readStudyDays(
  db: Executor,
  userId: string,
  timezone: Timezone,
  today: string,
  name: string | null = null,
): Promise<{ day: string; seconds: number }[]> {
  const { rows } = await db.execute<{ day: string; seconds: number }>(sql`
    select ${studiedDaySql(studySession.startedAt, timezone, today)} as day, sum(${studySession.activeSeconds})::int as seconds
    from ${studySession}
    where ${studySession.userId} = ${userId}${onlyTag(studySession.textId, userId, name)}
    group by 1 order by 1
  `);
  return rows;
}

// As escutas (`heard`), cada uma com a duração do áudio dela (D5): sem a variante da escuta, ou sem áudio nela, vale o da
// primeira variante do texto que tem áudio pronto. É o começo de um `with`.
export const heardSql = (userId: string, name: string | null) => sql`
  with fallback as (
    select distinct on (${textVariant.textId}) ${textVariant.textId} as text_id, ${audioFile.durationMs} as duration_ms
    from ${textVariant}
    inner join ${textTable} on ${textTable.id} = ${textVariant.textId} and ${textTable.userId} = ${userId}
    inner join ${audioFile} on ${audioFile.id} = ${textVariant.audioFileId}
      and ${audioFile.userId} = ${userId} and ${audioFile.status} = 'ready'
    order by ${textVariant.textId}, ${textVariant.position}
  ), heard as (
    select ${listen.id} as id, ${listen.listenedAt} as listened_at,
      coalesce(${audioFile.durationMs}, fallback.duration_ms, 0) as duration_ms
    from ${listen}
    left join ${textVariant} on ${textVariant.id} = ${listen.variantId}
    left join ${audioFile} on ${audioFile.id} = ${textVariant.audioFileId}
      and ${audioFile.userId} = ${userId} and ${audioFile.status} = 'ready'
    left join fallback on fallback.text_id = ${listen.textId}
    where ${listen.userId} = ${userId}${onlyTag(listen.textId, userId, name)}
  )
`;

export async function readListenDays(
  db: Executor,
  userId: string,
  timezone: Timezone,
  today: string,
  name: string | null = null,
): Promise<{ day: string; listens: number; audioMs: number }[]> {
  const { rows } = await db.execute<{ day: string; listens: number; audioMs: number }>(sql`
    ${heardSql(userId, name)}
    select ${studiedDaySql(sql`listened_at`, timezone, today)} as day,
      count(*)::int as listens,
      sum(duration_ms)::float8 as "audioMs"
    from heard
    group by 1 order by 1
  `);
  return rows;
}

// Junta o que cada consulta trouxe num dia só, por dia crescente.
export function mergeDays(...parts: readonly (readonly (Partial<DayStats> & { day: string })[])[]): DayStats[] {
  const days = new Map<string, DayStats>();
  for (const part of parts) {
    for (const row of part) {
      const empty = { seconds: 0, listens: 0, audioMs: 0, answers: 0, firsts: 0, correct: 0 };
      days.set(row.day, { ...empty, ...days.get(row.day), ...row });
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

// A meta atual e cada mudança com o dia em que ela aconteceu (D7).
export async function readGoalHistory(db: Executor, userId: string, timezone: Timezone): Promise<GoalHistory> {
  const { dailyGoalMinutes } = await readSettings(db, userId);
  const changes = await db
    .select({
      day: sql<string>`${localDaySql(dailyGoalChange.changedAt, timezone)}`,
      from: dailyGoalChange.fromMinutes,
      to: dailyGoalChange.toMinutes,
    })
    .from(dailyGoalChange)
    .where(eq(dailyGoalChange.userId, userId))
    .orderBy(asc(dailyGoalChange.changedAt), asc(dailyGoalChange.id));
  return { current: dailyGoalMinutes, changes };
}
