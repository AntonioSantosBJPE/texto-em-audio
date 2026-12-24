// O que a tela Progresso tira das palavras, dos cards e das escutas por texto (3.1, D11 a D14 e D17). Calculado dos
// eventos; nada é guardado.
import { and, asc, count, eq, max, type SQL, sql } from 'drizzle-orm';
import type { DayStats, Period, ProgressData, TopText } from '@/domain/progress/contract';
import { periodStart } from '@/domain/progress/days';
import { rankTopTexts, type TopCandidate } from '@/domain/progress/top';
import { type WordEvent, wordsCurve } from '@/domain/progress/words-curve';
import type { Settings } from '@/domain/settings';
import type { Timezone } from '@/domain/timezones';
import { countVocabulary, type VocabularyEntry } from '@/domain/words/count';
import { MATURE_DAYS } from '../cards/card-stats';
import { isKindEnabled, readCandidates } from '../cards/review';
import { listen, tag, textTable, textTag, word, wordOccurrence, wordStatusChange } from '../db/schema';
import type { Executor } from '../texts/texts';

// `tag`: a que existe e está aplicada; `null` é o Geral.
type Scope = { timezone: Timezone; today: string; tag: string | null };

// Os textos que têm a tag hoje (D15).
const taggedTexts = (userId: string, name: string) => sql`(
  select ${textTag.textId} from ${textTag} inner join ${tag} on ${tag.id} = ${textTag.tagId}
  where ${tag.userId} = ${userId} and ${tag.name} = ${name}
)`;

const dayOf = (column: SQL, timezone: Timezone) =>
  sql<string>`to_char((${column} at time zone ${timezone})::date, 'YYYY-MM-DD')`;

async function readWordEvents(db: Executor, userId: string, timezone: Timezone): Promise<WordEvent[]> {
  return db
    .select({
      wordId: wordStatusChange.wordId,
      kind: sql<WordEvent['kind']>`${wordStatusChange.kind}`,
      to: sql<WordEvent['to']>`${wordStatusChange.toStatus}`,
      baseWordId: wordStatusChange.baseWordId,
      day: dayOf(sql`${wordStatusChange.changedAt}`, timezone),
    })
    .from(wordStatusChange)
    .where(eq(wordStatusChange.userId, userId))
    .orderBy(asc(wordStatusChange.changedAt), asc(wordStatusChange.receivedAt), asc(wordStatusChange.id));
}

// As palavras que aparecem nos textos da tag.
async function readTagWords(db: Executor, userId: string, name: string): Promise<Set<string>> {
  const rows = await db
    .selectDistinctOn([wordOccurrence.wordId], { wordId: wordOccurrence.wordId })
    .from(wordOccurrence)
    .where(and(eq(wordOccurrence.userId, userId), sql`${wordOccurrence.textId} in ${taggedTexts(userId, name)}`));
  return new Set(rows.map((row) => row.wordId));
}

// A situação de agora, na conta da D12 da 2.2: o grupo é a base (a conta junta as repetidas) e o status é o dela, que
// as formas espelham.
async function readVocabulary(db: Executor, userId: string, name: string | null) {
  const inTag =
    name === null
      ? undefined
      : sql`${word.id} in (
          select ${wordOccurrence.wordId} from ${wordOccurrence}
          where ${wordOccurrence.userId} = ${userId} and ${wordOccurrence.textId} in ${taggedTexts(userId, name)}
        )`;
  const entries = await db
    .select({
      group: sql<string>`coalesce(${word.baseWordId}, ${word.id})`,
      status: sql<VocabularyEntry['status']>`${word.status}`,
    })
    .from(word)
    .where(and(eq(word.userId, userId), inTag));
  return countVocabulary(entries);
}

export async function readWords(
  db: Executor,
  userId: string,
  { timezone, today, tag: name }: Scope,
): Promise<ProgressData['words']> {
  const { known, percent } = await readVocabulary(db, userId, name);
  const events = await readWordEvents(db, userId, timezone);
  const members = name === null ? undefined : await readTagWords(db, userId, name);
  return { now: known, percent, series: wordsCurve(events, today, members) };
}

export type CardDay = Pick<DayStats, 'day' | 'answers' | 'firsts' | 'correct'>;

// Maduros sobre o total na situação de hoje e, por dia, as respostas sem o estudo livre. O acerto segue a 2.1c: a primeira
// resposta de cada card no dia, sem o card novo, só de card que existe, não arquivado e de tipo ligado.
export async function readCards(
  db: Executor,
  userId: string,
  settings: Pick<Settings, 'listeningCards' | 'readingCards'>,
  { timezone, today, tag: name }: Scope,
): Promise<ProgressData['cards'] & { days: CardDay[] }> {
  const inTag = name === null ? sql`true` : sql`text_id in ${taggedTexts(userId, name)}`;
  const tagged =
    name === null
      ? null
      : new Set(
          (await db.execute<{ text_id: string }>(sql`select * from ${taggedTexts(userId, name)} as t`)).rows.map(
            (row) => row.text_id,
          ),
        );
  const cards = (await readCandidates(db, userId)).filter(
    (item) => !item.archived && isKindEnabled(item, settings) && tagged?.has(item.textId) !== false,
  );
  // O relógio adiantado, na virada, entra em hoje, como nos números da 2.1c.
  const { rows } = await db.execute<CardDay>(sql`
    with mine as (
      select card_id, round, rating, reviewed_at,
        least((reviewed_at at time zone ${timezone})::date, ${today}::date) as day
      from card_review
      where user_id = ${userId} and round is not null and ${inTag}
    ), ranked as (
      select day, rating, round,
        coalesce(card_id = any(${sql.param(cards.map((item) => item.cardId))}::uuid[]), false) as counted,
        row_number() over (partition by card_id, day order by reviewed_at, round) as n
      from mine
    )
    select to_char(day, 'YYYY-MM-DD') as day, count(*)::int as answers,
      (count(*) filter (where counted and n = 1 and round <> 0))::int as firsts,
      (count(*) filter (where counted and n = 1 and round <> 0 and rating >= 2))::int as correct
    from ranked
    group by ranked.day
    order by ranked.day
  `);
  return { total: cards.length, mature: cards.filter((item) => item.scheduledDays >= MATURE_DAYS).length, days: rows };
}

// D14: os mais ouvidos de cada período, arquivados também.
export async function readTopTexts(
  db: Executor,
  userId: string,
  { timezone, today, tag: name }: Scope,
): Promise<Record<Period, TopText[]>> {
  const day = dayOf(sql`${listen.listenedAt}`, timezone);
  const since = (period: Period) => {
    const start = periodStart(today, period);
    return start === null ? count() : sql<number>`(count(*) filter (where ${day} >= ${start}))::int`;
  };
  const rows = await db
    .select({
      textId: textTable.id,
      number: textTable.number,
      title: textTable.title,
      phase: sql<TopText['phase']>`${textTable.phase}`,
      lastListenedAt: max(listen.listenedAt),
      '7d': since('7d'),
      '30d': since('30d'),
      '90d': since('90d'),
      tudo: since('tudo'),
    })
    .from(listen)
    .innerJoin(textTable, and(eq(textTable.id, listen.textId), eq(textTable.userId, userId)))
    .where(
      and(eq(listen.userId, userId), name === null ? undefined : sql`${listen.textId} in ${taggedTexts(userId, name)}`),
    )
    .groupBy(textTable.id);
  const ranked = (period: Period) =>
    rankTopTexts(
      rows.map(
        ({ textId, number, title, phase, lastListenedAt, ...counts }): TopCandidate => ({
          textId,
          number,
          title,
          phase,
          listens: counts[period],
          lastListenedAt: lastListenedAt?.toISOString() ?? '',
        }),
      ),
    );
  return { '7d': ranked('7d'), '30d': ranked('30d'), '90d': ranked('90d'), tudo: ranked('tudo') };
}
