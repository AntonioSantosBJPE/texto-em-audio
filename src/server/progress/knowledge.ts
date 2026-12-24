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
import { isKindEnabled } from '../cards/review';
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
  const kinds = (['listening', 'reading'] as const).filter((kind) => isKindEnabled({ kind }, settings));
  // Os cards que contam, a regra da tela Cards. Só as colunas da conta: com milhares deles, trazer o baralho inteiro
  // (`readCandidates`) custava seis vezes mais.
  const counted = sql`
    select c.id, c.scheduled_days, t.id as text_id from card c
    inner join sentence s on s.id = c.sentence_id
    inner join text_variant v on v.id = s.variant_id
    inner join text t on t.id = v.text_id and t.user_id = ${userId}
    where c.user_id = ${userId} and t.archived_at is null and c.kind = any(${sql.param(kinds)}::text[])
  `;
  const totals = await db.execute<ProgressData['cards']>(sql`
    select count(*)::int as total, (count(*) filter (where scheduled_days >= ${MATURE_DAYS}))::int as mature
    from (${counted}) as counted
    where ${inTag}
  `);
  // O relógio adiantado, na virada, entra em hoje, como nos números da 2.1c.
  const { rows } = await db.execute<CardDay>(sql`
    with counted as (${counted}), mine as (
      select card_id, round, rating, reviewed_at,
        least((reviewed_at at time zone ${timezone})::date, ${today}::date) as day
      from card_review
      where user_id = ${userId} and round is not null and ${inTag}
    ), ranked as (
      select day, rating, round, counted.id is not null as counted,
        row_number() over (partition by card_id, day order by reviewed_at, round) as n
      from mine
      left join counted on counted.id = mine.card_id
    )
    select to_char(day, 'YYYY-MM-DD') as day, count(*)::int as answers,
      (count(*) filter (where counted and n = 1 and round <> 0))::int as firsts,
      (count(*) filter (where counted and n = 1 and round <> 0 and rating >= 2))::int as correct
    from ranked
    group by ranked.day
    order by ranked.day
  `);
  return { total: totals.rows[0]?.total ?? 0, mature: totals.rows[0]?.mature ?? 0, days: rows };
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
