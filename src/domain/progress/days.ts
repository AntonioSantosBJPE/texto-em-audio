// Dias de calendário, meta de cada dia e ofensiva (spec 3.1, D7 e D8). A 3.2 usa as mesmas contas na Hoje.
import type { GoalHistory, Period } from './contract';

const DAY_MS = 86_400_000;

const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, amount: number): string {
  return new Date(toMs(day) + amount * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY_MS);
}

// A segunda-feira da semana do dia.
export function weekStart(day: string): string {
  return addDays(day, -((new Date(toMs(day)).getUTCDay() + 6) % 7));
}

export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

const PERIOD_DAYS = { '7d': 7, '30d': 30, '90d': 90 } as const;

// O primeiro dia do período, contando hoje; "Tudo" não tem limite.
export function periodStart(today: string, period: Period): string | null {
  return period === 'tudo' ? null : addDays(today, 1 - PERIOD_DAYS[period]);
}

// D7: a que valia no fim do dia.
export function goalOn(day: string, history: GoalHistory): number {
  let goal = history.changes[0]?.from ?? history.current;
  for (const change of history.changes) if (change.day <= day) goal = change.to;
  return goal;
}

export function goalMet(seconds: number, goalMinutes: number): boolean {
  return seconds >= goalMinutes * 60;
}

// Os dias, até hoje, em que a meta que valia neles foi batida.
function metDays(days: readonly { day: string; seconds: number }[], history: GoalHistory, today: string): Set<string> {
  return new Set(
    days
      .filter((item) => item.day <= today && goalMet(item.seconds, goalOn(item.day, history)))
      .map((item) => item.day),
  );
}

// O primeiro dia em que uma sequência chegou a cada tamanho pedido (3.2, D11): vale mesmo que ela tenha quebrado depois.
export function firstStreakDays(
  days: readonly { day: string; seconds: number }[],
  history: GoalHistory,
  today: string,
  targets: readonly number[],
): Map<number, string> {
  const found = new Map<number, string>();
  let length = 0;
  let previous = '';
  for (const day of [...metDays(days, history, today)].sort()) {
    length = previous !== '' && addDays(previous, 1) === day ? length + 1 : 1;
    previous = day;
    if (targets.includes(length) && !found.has(length)) found.set(length, day);
  }
  return found;
}

// D8: dias de calendário seguidos com a meta batida. Hoje soma quando bate e, se ainda não, não quebra a atual.
export function streaks(
  days: readonly { day: string; seconds: number }[],
  history: GoalHistory,
  today: string,
): { current: number; longest: number } {
  const met = metDays(days, history, today);
  let longest = 0;
  for (const day of met) {
    if (met.has(addDays(day, -1))) continue;
    let length = 1;
    while (met.has(addDays(day, length))) length += 1;
    longest = Math.max(longest, length);
  }
  let current = 0;
  for (let day = met.has(today) ? today : addDays(today, -1); met.has(day); day = addDays(day, -1)) current += 1;
  return { current, longest };
}
