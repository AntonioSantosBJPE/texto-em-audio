// Tudo o que depende do período e do agrupamento, calculado no aparelho sobre uma leitura só (spec 3.1, design 2.1).
import { retentionPercent } from '../card-stats';
import { minutesFromSeconds } from '../today';
import type { DayStats, KnownPoint, Period, ProgressData, TopText } from './contract';
import { addDays, daysBetween, goalMet, goalOn, monthStart, periodStart, streaks, weekStart } from './days';
import { type ChosenGrouping, defaultGrouping, type Grouping } from './search';

export const HEAT_WEEKS = 13;
// D9: acima disto, "Tudo" agrupa por mês.
export const MAX_WEEK_COLUMNS = 53;

export type TimeColumn = {
  // Primeiro e último dia da coluna, já cortados pelo período.
  start: string;
  end: string;
  seconds: number;
  // Linha da meta e cinza: só em dia e sem tag (D9, D16); senão `null`.
  goalMinutes: number | null;
  met: boolean | null;
};

export type HeatDay = {
  day: string;
  seconds: number;
  // 0 sem estudo, 1 até 1/3 da meta, 2 até 2/3, 3 abaixo da meta, 4 meta batida (D6).
  level: 0 | 1 | 2 | 3 | 4;
  goalMinutes: number;
  // Com tag nunca é `true` (D16): o tom é o mesmo, sem a marca.
  met: boolean;
};

export type CardColumn = { start: string; end: string; answers: number };

export type ProgressSummary = {
  // O primeiro dia do período; em "Tudo", o primeiro com sessão, escuta ou resposta (hoje, se não há).
  start: string;
  end: string;
  totals: {
    seconds: number;
    minutes: number;
    averageMinutes: number;
    listens: number;
    audioMs: number;
    completedTexts: number;
    totalTexts: number;
  };
  time: { grouping: Grouping; columns: TimeColumn[] };
  // Das 13 semanas, de segunda até hoje.
  heat: { days: HeatDay[]; studiedDays: number; metDays: number | null };
  streak: { current: number; longest: number } | null;
  words: {
    now: number;
    // "+N no período"; `null` em "Tudo" (D11).
    change: number | null;
    // O primeiro dia com histórico; `null` sem histórico.
    historyStart: string | null;
    // O período começa antes do histórico (D12).
    startsAtHistory: boolean;
    // Um ponto por dia, do começo do período ou do histórico até hoje.
    series: KnownPoint[];
  };
  cards: {
    grouping: Grouping;
    columns: CardColumn[];
    answers: number;
    retention: number | null;
    total: number;
    mature: number;
  };
  top: TopText[];
};

const bucketOf: Record<Grouping, (day: string) => string> = {
  day: (day) => day,
  week: weekStart,
  month: monthStart,
};

// Os dias de `start` a `end`, em colunas.
function buckets(start: string, end: string, grouping: Grouping): { start: string; end: string; days: string[] }[] {
  const columns: { key: string; days: string[] }[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const key = bucketOf[grouping](day);
    const last = columns.at(-1);
    if (last?.key === key) last.days.push(day);
    else columns.push({ key, days: [day] });
  }
  return columns.map(({ days }) => ({ start: days[0] ?? start, end: days.at(-1) ?? start, days }));
}

// "Tudo": semana, ou mês com mais de 53 semanas.
function allGrouping(start: string, end: string): Grouping {
  return daysBetween(weekStart(start), weekStart(end)) / 7 + 1 > MAX_WEEK_COLUMNS ? 'month' : 'week';
}

const total = (days: readonly DayStats[], field: keyof Omit<DayStats, 'day'>) =>
  days.reduce((sum, item) => sum + item[field], 0);

function heatLevel(seconds: number, goalMinutes: number): HeatDay['level'] {
  if (seconds <= 0) return 0;
  if (goalMet(seconds, goalMinutes)) return 4;
  const goal = goalMinutes * 60;
  if (seconds * 3 <= goal) return 1;
  return seconds * 3 <= goal * 2 ? 2 : 3;
}

function wordsOf(data: ProgressData, start: string | null): ProgressSummary['words'] {
  const { now, series } = data.words;
  const historyStart = series[0]?.day ?? null;
  const startsAtHistory = historyStart !== null && start !== null && start < historyStart;
  const points: KnownPoint[] = [];
  let change: number | null = null;
  // No fim da véspera do período; antes do histórico não havia palavra conhecida.
  let before = 0;
  if (historyStart !== null) {
    const byDay = new Map(series.map((point) => [point.day, point.known]));
    let known = 0;
    for (let day = historyStart; day <= data.today; day = addDays(day, 1)) {
      known = byDay.get(day) ?? known;
      if (start !== null && day < start) before = known;
      else points.push({ day, known });
    }
  }
  if (start !== null) change = now - before;
  return { now, change, historyStart, startsAtHistory, series: points };
}

export function summarize(data: ProgressData, period: Period, requested: ChosenGrouping | null): ProgressSummary {
  const { today, goal, tag } = data;
  const history = data.days.filter((item) => item.day <= today);
  const byDay = new Map(history.map((item) => [item.day, item]));
  const fixed = periodStart(today, period);
  const firstActive = history.find((item) => item.seconds > 0 || item.listens > 0 || item.answers > 0)?.day;
  const start = fixed ?? firstActive ?? today;
  const inPeriod = history.filter((item) => item.day >= start);
  const secondsOn = (day: string) => byDay.get(day)?.seconds ?? 0;

  // D4: a média começa no primeiro dia com estudo.
  const firstStudy = history.find((item) => item.seconds > 0)?.day;
  const averageFrom = firstStudy !== undefined && firstStudy > start ? firstStudy : start;
  const seconds = total(inPeriod, 'seconds');
  const averageMinutes =
    firstStudy === undefined ? 0 : minutesFromSeconds(seconds / (daysBetween(averageFrom, today) + 1));

  const grouping = period === 'tudo' ? allGrouping(start, today) : (requested ?? defaultGrouping(period));
  const goalLine = grouping === 'day' && tag === null;
  const columns = buckets(start, today, grouping).map((column): TimeColumn => {
    const sum = column.days.reduce((acc, day) => acc + secondsOn(day), 0);
    const goalMinutes = goalLine ? goalOn(column.start, goal) : null;
    return {
      start: column.start,
      end: column.end,
      seconds: sum,
      goalMinutes,
      met: goalMinutes === null ? null : goalMet(sum, goalMinutes),
    };
  });

  const heatStart = addDays(weekStart(today), -7 * (HEAT_WEEKS - 1));
  const heat: HeatDay[] = [];
  for (let day = heatStart; day <= today; day = addDays(day, 1)) {
    const goalMinutes = goalOn(day, goal);
    const value = secondsOn(day);
    const level = heatLevel(value, goalMinutes);
    heat.push({ day, seconds: value, level, goalMinutes, met: tag === null && level === 4 });
  }

  // D13: dia em 7d e 30d, semana em 90d e, em "Tudo", como o tempo; a escolha do gráfico de tempo não muda os cards.
  const cardGrouping = period === 'tudo' ? grouping : defaultGrouping(period);
  const cardColumns = buckets(start, today, cardGrouping).map(
    (column): CardColumn => ({
      start: column.start,
      end: column.end,
      answers: column.days.reduce((acc, day) => acc + (byDay.get(day)?.answers ?? 0), 0),
    }),
  );

  return {
    start,
    end: today,
    totals: {
      seconds,
      minutes: minutesFromSeconds(seconds),
      averageMinutes,
      listens: total(inPeriod, 'listens'),
      audioMs: total(inPeriod, 'audioMs'),
      completedTexts: data.texts.done,
      totalTexts: Object.values(data.texts).reduce((sum, count) => sum + count, 0),
    },
    time: { grouping, columns },
    heat: {
      days: heat,
      studiedDays: heat.filter((item) => item.seconds > 0).length,
      metDays: tag === null ? heat.filter((item) => item.met).length : null,
    },
    streak: tag === null ? streaks(history, goal, today) : null,
    words: wordsOf(data, fixed),
    cards: {
      grouping: cardGrouping,
      columns: cardColumns,
      answers: total(inPeriod, 'answers'),
      retention: retentionPercent(total(inPeriod, 'correct'), total(inPeriod, 'firsts')),
      total: data.cards.total,
      mature: data.cards.mature,
    },
    top: data.top[period],
  };
}
