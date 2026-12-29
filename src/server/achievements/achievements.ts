// Os carimbos (spec 3.2, design 2.3 e 2.4): confere pelos eventos, grava o que falta e nunca tira. Em série: no teste a
// conexão é uma só.
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  ACHIEVEMENTS,
  type Achievement,
  type AchievementMetric,
  type AchievementProgress,
  type AchievementsData,
  type EarnedAchievement,
  firstDaysDone,
} from '@/domain/achievements';
import { firstStreakDays, streaks } from '@/domain/progress/days';
import { firstDaysKnown } from '@/domain/progress/words-curve';
import { localDay, type Timezone } from '@/domain/timezones';
import { newId } from '@/shared/lib/id';
import { achievement, cardReviewCounted, phaseChange } from '../db/schema';
import { heardSql, localDaySql, readGoalHistory, readStudyDays, studiedDaySql } from '../progress/days';
import { readVocabulary, readWordEvents } from '../progress/knowledge';
import { readPhaseCounts } from '../progress/time';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';

type Clock = { timezone: Timezone; today: string };
type Pending = readonly Achievement[];

const targetsOf = (pending: Pending, metric: AchievementMetric) =>
  pending.filter((item) => item.metric === metric).map((item) => item.target);

// De "quanto foi preciso → em que dia" para "chave → dia".
function keyed(pending: Pending, metric: AchievementMetric, days: ReadonlyMap<number, string>): [string, string][] {
  return pending
    .filter((item) => item.metric === metric)
    .flatMap((item) => {
      const day = days.get(item.target);
      return day === undefined ? [] : [[item.key, day] as [string, string]];
    });
}

async function textDays(db: Executor, userId: string, { timezone, today }: Clock, pending: Pending) {
  const targets = targetsOf(pending, 'texts');
  if (targets.length === 0) return [];
  const changes = await db
    .select({
      from: phaseChange.fromPhase,
      to: phaseChange.toPhase,
      day: sql<string>`${studiedDaySql(phaseChange.changedAt, timezone, today)}`,
    })
    .from(phaseChange)
    .where(eq(phaseChange.userId, userId))
    .orderBy(asc(phaseChange.changedAt), asc(phaseChange.receivedAt), asc(phaseChange.id));
  return keyed(pending, 'texts', firstDaysDone(changes, targets));
}

// A escuta de número N e a que fez a soma das durações chegar a cada total de horas.
async function listeningDays(db: Executor, userId: string, { timezone, today }: Clock, pending: Pending) {
  const counts = targetsOf(pending, 'listens');
  const sums = targetsOf(pending, 'audioMs');
  if (counts.length + sums.length === 0) return [];
  const { rows } = await db.execute<{ metric: 'listens' | 'audioMs'; target: number; day: string }>(sql`
    ${heardSql(userId, null)}, running as (
      select listened_at, row_number() over w as n, sum(duration_ms) over w as total
      from heard
      window w as (order by listened_at, id)
    ), wanted as (
      select 'listens' as metric, unnest(${sql.param(counts)}::float8[]) as target
      union all
      select 'audioMs', unnest(${sql.param(sums)}::float8[])
    )
    select wanted.metric, wanted.target, ${studiedDaySql(sql`first.listened_at`, timezone, today)} as day
    from wanted
    cross join lateral (
      select listened_at from running
      where case when wanted.metric = 'listens' then running.n >= wanted.target else running.total >= wanted.target end
      order by running.n limit 1
    ) as first
  `);
  const daysOf = (metric: 'listens' | 'audioMs') =>
    new Map(rows.filter((row) => row.metric === metric).map((row) => [row.target, row.day]));
  return [...keyed(pending, 'listens', daysOf('listens')), ...keyed(pending, 'audioMs', daysOf('audioMs'))];
}

async function wordDays(db: Executor, userId: string, { timezone, today }: Clock, pending: Pending) {
  const targets = targetsOf(pending, 'words');
  if (targets.length === 0) return [];
  return keyed(pending, 'words', firstDaysKnown(await readWordEvents(db, userId, timezone), today, targets));
}

// Respostas sem o estudo livre (`round` vazio): a N-ésima e o N-ésimo dia distinto.
async function cardDays(db: Executor, userId: string, { timezone, today }: Clock, pending: Pending) {
  const counts = targetsOf(pending, 'answers');
  const days = targetsOf(pending, 'answerDays');
  if (counts.length + days.length === 0) return [];
  const { rows } = await db.execute<{ metric: 'answers' | 'answerDays'; target: number; day: string }>(sql`
    with mine as (
      select ${studiedDaySql(cardReviewCounted.reviewedAt, timezone, today)} as day,
        row_number() over (order by ${cardReviewCounted.reviewedAt}, ${cardReviewCounted.id}) as n
      from ${cardReviewCounted}
      where ${cardReviewCounted.userId} = ${userId} and ${cardReviewCounted.round} is not null
    ), dated as (
      select day, row_number() over (order by day) as n from (select distinct day from mine) as distinct_days
    )
    select 'answers' as metric, mine.n::int as target, mine.day from mine
    where mine.n = any(${sql.param(counts)}::int[])
    union all
    select 'answerDays', dated.n::int, dated.day from dated
    where dated.n = any(${sql.param(days)}::int[])
  `);
  const daysOf = (metric: 'answers' | 'answerDays') =>
    new Map(rows.filter((row) => row.metric === metric).map((row) => [row.target, row.day]));
  return [...keyed(pending, 'answers', daysOf('answers')), ...keyed(pending, 'answerDays', daysOf('answerDays'))];
}

async function readTotals(db: Executor, userId: string, timezone: Timezone) {
  const heard = await db.execute<{ listens: number; audioMs: number }>(sql`
    ${heardSql(userId, null)}
    select count(*)::int as listens, coalesce(sum(duration_ms), 0)::float8 as "audioMs" from heard
  `);
  const answered = await db.execute<{ answers: number; answerDays: number }>(sql`
    select count(*)::int as answers,
      count(distinct ${localDaySql(cardReviewCounted.reviewedAt, timezone)})::int as "answerDays"
    from ${cardReviewCounted}
    where ${cardReviewCounted.userId} = ${userId} and ${cardReviewCounted.round} is not null
  `);
  return {
    listens: heard.rows[0]?.listens ?? 0,
    audioMs: heard.rows[0]?.audioMs ?? 0,
    answers: answered.rows[0]?.answers ?? 0,
    answerDays: answered.rows[0]?.answerDays ?? 0,
  };
}

async function readEarned(db: Executor, userId: string): Promise<EarnedAchievement[]> {
  const rows = await db
    .select({ key: achievement.key, day: achievement.earnedOn, seenAt: achievement.seenAt })
    .from(achievement)
    .where(eq(achievement.userId, userId));
  const byKey = new Map(rows.map((row) => [row.key, row]));
  // Na ordem do catálogo; chave que saiu da lista não aparece.
  return ACHIEVEMENTS.flatMap(({ key }) => {
    const row = byKey.get(key);
    return row ? [{ key, day: row.day, seen: row.seenAt !== null }] : [];
  });
}

export async function checkAchievements(
  db: Executor,
  userId: string,
  now: Date = new Date(),
): Promise<AchievementsData> {
  const { timezone } = await readSettings(db, userId);
  const clock = { timezone, today: localDay(now.toISOString(), timezone) };
  let earned = await readEarned(db, userId);
  const owned = new Set(earned.map((item) => item.key));
  const pending = ACHIEVEMENTS.filter((item) => !owned.has(item.key));

  const goal = await readGoalHistory(db, userId, timezone);
  const study = await readStudyDays(db, userId, timezone, clock.today);
  const progress: AchievementProgress = {
    ...(await readTotals(db, userId, timezone)),
    texts: (await readPhaseCounts(db, userId, null)).done,
    words: (await readVocabulary(db, userId, null)).known,
    streak: streaks(study, goal, clock.today).current,
  };

  const found = [
    ...(await textDays(db, userId, clock, pending)),
    ...(await listeningDays(db, userId, clock, pending)),
    ...(await wordDays(db, userId, clock, pending)),
    ...keyed(pending, 'streak', firstStreakDays(study, goal, clock.today, targetsOf(pending, 'streak'))),
    ...(await cardDays(db, userId, clock, pending)),
  ];
  if (found.length > 0) {
    // Outro aparelho conferindo ao mesmo tempo: fica a primeira gravação (design §4).
    await db
      .insert(achievement)
      .values(found.map(([key, earnedOn]) => ({ id: newId(), userId, key, earnedOn })))
      .onConflictDoNothing({ target: [achievement.userId, achievement.key] });
    earned = await readEarned(db, userId);
  }
  return { status: 'ok', earned, progress };
}

// D14: cada carimbo é entregue a uma janela só.
export async function markAchievementsSeen(
  db: Executor,
  userId: string,
  keys: readonly string[],
): Promise<{ status: 'ok'; claimed: string[] }> {
  const rows = await db
    .update(achievement)
    .set({ seenAt: sql`now()` })
    .where(and(eq(achievement.userId, userId), inArray(achievement.key, [...keys]), isNull(achievement.seenAt)))
    .returning({ key: achievement.key });
  return { status: 'ok', claimed: rows.map((row) => row.key) };
}
