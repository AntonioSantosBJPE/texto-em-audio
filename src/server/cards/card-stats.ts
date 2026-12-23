import { and, asc, eq, gte, isNotNull } from 'drizzle-orm';
import type { CardStats } from '@/domain/card-stats';
import { isCardReady } from '@/domain/cards';
import { type DayWindow, dayWindow } from '@/domain/today';
import { cardReview } from '../db/schema';
import { readSettings } from '../settings/settings';
import type { Executor } from '../texts/texts';
import { readCandidates } from './review';

const MATURE_DAYS = 21;
const RETENTION_DAYS = 30;
const DAYS_AHEAD = 6;

export async function readCardStats(db: Executor, userId: string, now: Date = new Date()): Promise<CardStats> {
  const settings = await readSettings(db, userId);
  const { timezone } = settings;
  const cards = (await readCandidates(db, userId)).filter(
    (item) => !item.archived && (item.kind === 'listening' ? settings.listeningCards : settings.readingCards),
  );
  const today = dayWindow(now.getTime(), timezone);
  // Dia a dia a partir de hoje: num fuso com horário de verão nem todo dia tem 24 horas.
  const ahead: DayWindow[] = [];
  let last = today;
  for (let i = 0; i < DAYS_AHEAD; i += 1) {
    last = dayWindow(last.endMs, timezone);
    ahead.push(last);
  }
  // O começo de cada dia da janela, de hoje para trás: a resposta acha o seu sem converter o fuso linha a linha (são
  // milhares).
  let first = today;
  const starts = [today.startMs];
  for (let i = 1; i < RETENTION_DAYS; i += 1) {
    first = dayWindow(first.startMs - 1, timezone);
    starts.push(first.startMs);
  }

  // Só a revisão normal (D13) e só de card que ainda existe (D22).
  const reviews = await db
    .select({
      cardId: cardReview.cardId,
      round: cardReview.round,
      rating: cardReview.rating,
      reviewedAt: cardReview.reviewedAt,
    })
    .from(cardReview)
    .where(
      and(
        eq(cardReview.userId, userId),
        isNotNull(cardReview.round),
        isNotNull(cardReview.cardId),
        gte(cardReview.reviewedAt, new Date(first.startMs)),
      ),
    )
    .orderBy(asc(cardReview.reviewedAt), asc(cardReview.round));
  const counted = new Set(cards.map((item) => item.cardId));
  // A primeira resposta de cada card em cada dia.
  const firsts = new Map<string, { round: number | null; rating: number }>();
  for (const row of reviews) {
    if (row.cardId === null || !counted.has(row.cardId)) continue;
    const key = `${row.cardId} ${starts.findIndex((start) => row.reviewedAt.getTime() >= start)}`;
    if (!firsts.has(key)) firsts.set(key, row);
  }
  const answers = [...firsts.values()].filter((row) => row.round !== 0);

  const scheduled = cards
    .filter((item) => item.reps > 0 && item.dueAt !== null && isCardReady(item.kind, item))
    .map((item) => Date.parse(item.dueAt ?? ''));
  return {
    status: 'ok',
    total: cards.length,
    mature: cards.filter((item) => item.scheduledDays >= MATURE_DAYS).length,
    retention:
      answers.length === 0
        ? null
        : Math.round((answers.filter((row) => row.rating >= 2).length / answers.length) * 100),
    nextDays: ahead.map((day) => scheduled.filter((due) => due >= day.startMs && due < day.endMs).length),
  };
}
