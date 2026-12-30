// Regra pura da Hoje (spec 1.11, design 3.1; spec 3.2): a janela do dia no fuso, os minutos, a meta, a ofensiva, o
// destaque e a revisão. Sem relógio: quem chama passa o instante.

import { primaryMode, type StudyMode } from './phase';
import { type Criterion, criterionKey, EMPTY_CRITERION } from './playlist';
import type { GoalHistory } from './progress/contract';
import { addDays, goalMet, goalOn, streaks, weekStart } from './progress/days';
import { sortTexts } from './text-list';
import type { Phase, TextSummary } from './texts';
import { localDay, type Timezone, timezoneOffsetMinutes } from './timezones';

export const OTHERS_LIMIT = 4;

export type DayWindow = { day: string; startMs: number; endMs: number };

const DAY_MS = 86_400_000;

// Meia-noite do dia "AAAA-MM-DD" no fuso, em instante. O deslocamento é conferido de novo no resultado: num fuso com
// horário de verão o do meio-dia pode não ser o da meia-noite.
function startOfDay(day: string, timezone: Timezone): number {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const utcMidnight = Date.UTC(year, month - 1, date);
  const first = timezoneOffsetMinutes(timezone, utcMidnight);
  const guess = utcMidnight - first * 60_000;
  const second = timezoneOffsetMinutes(timezone, guess);
  return second === first ? guess : utcMidnight - second * 60_000;
}

// O dia de `nowMs` no fuso: início inclusivo, fim exclusivo (o início do dia seguinte).
export function dayWindow(nowMs: number, timezone: Timezone): DayWindow {
  const day = localDay(new Date(nowMs).toISOString(), timezone);
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, date) + DAY_MS).toISOString().slice(0, 10);
  return { day, startMs: startOfDay(day, timezone), endMs: startOfDay(next, timezone) };
}

// D3: soma em segundos primeiro, depois piso em minutos; nunca por sessão.
export function minutesFromSeconds(totalSeconds: number): number {
  return Math.floor(Math.max(0, totalSeconds) / 60);
}

export type GoalProgress = { minutes: number; goal: number; remaining: number; done: boolean; percent: number };

export function goalProgress(minutes: number, goalMinutes: number): GoalProgress {
  const percent = goalMinutes <= 0 ? 100 : Math.min(100, Math.floor((minutes / goalMinutes) * 100));
  return {
    minutes,
    goal: goalMinutes,
    remaining: Math.max(0, goalMinutes - minutes),
    done: minutes >= goalMinutes,
    percent,
  };
}

// Os dias da onda (D3): o computador mostra todos, o celular os 14 últimos.
export const WAVE_DAYS = 30;

export type WaveDay = { day: string; minutes: number; goalMinutes: number; met: boolean };

export type WeekDay = { day: string; met: boolean; when: 'past' | 'today' | 'future' };

// O card da meta: os minutos de hoje, a ofensiva atual e a maior, a onda (hoje no fim) e a semana de segunda a domingo.
export type GoalPanel = {
  // O dia no fuso de Ajustes (AAAA-MM-DD).
  today: string;
  minutes: number;
  goalMinutes: number;
  streak: { current: number; longest: number };
  wave: WaveDay[];
  week: WeekDay[];
};

// D1: dia, meta de cada dia e ofensiva são as contas do Progresso (spec 3.1, D7 e D8).
export function goalPanel(
  days: readonly { day: string; seconds: number }[],
  history: GoalHistory,
  today: string,
): GoalPanel {
  const secondsByDay = new Map(days.map((item) => [item.day, item.seconds]));
  const read = (day: string): WaveDay => {
    const seconds = secondsByDay.get(day) ?? 0;
    const goalMinutes = goalOn(day, history);
    return { day, minutes: minutesFromSeconds(seconds), goalMinutes, met: goalMet(seconds, goalMinutes) };
  };
  const monday = weekStart(today);
  const { minutes, goalMinutes } = read(today);
  return {
    today,
    minutes,
    goalMinutes,
    streak: streaks(days, history, today),
    wave: Array.from({ length: WAVE_DAYS }, (_, index) => read(addDays(today, index + 1 - WAVE_DAYS))),
    week: Array.from({ length: 7 }, (_, index): WeekDay => {
      const day = addDays(monday, index);
      let when: WeekDay['when'] = 'today';
      if (day < today) when = 'past';
      if (day > today) when = 'future';
      return { day, met: day <= today && read(day).met, when };
    }),
  };
}

export const RISK_HOUR = 20;
export const RISK_MIN_STREAK = 2;

export type RiskInput = {
  // O instante do aparelho; o fuso é o de Ajustes.
  nowMs: number;
  // O dia da leitura que está na tela: virou o dia, o aviso espera a próxima.
  today: string;
  timezone: Timezone;
  current: number;
  done: boolean;
};

// D7: a partir das 20h, com ofensiva de 2 dias ou mais e a meta de hoje por bater.
export function isAtRisk({ nowMs, today, timezone, current, done }: RiskInput): boolean {
  if (done || current < RISK_MIN_STREAK) return false;
  if (localDay(new Date(nowMs).toISOString(), timezone) !== today) return false;
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(
    nowMs,
  );
  return Number(hour) >= RISK_HOUR;
}

// "Quarta · 9 de dezembro", no fuso (C-08).
export function formatTodayHeading(nowIso: string, timezone: Timezone): string {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(new Date(nowIso));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const weekday = part('weekday').replace(/-feira$/, '');
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · ${part('day')} de ${part('month')}`;
}

export type TodayCandidate = Pick<
  TextSummary,
  'id' | 'number' | 'title' | 'phase' | 'archived' | 'createdAt' | 'lastStudiedAt' | 'incompleteReason'
>;

export type TodayPick<T extends TodayCandidate> = {
  focus: { kind: 'continue' | 'start'; text: T } | null;
  others: T[];
  // Seção "Começar": o cadastrado por último sem estudo e com frases, quando o destaque é "continue" ou não há destaque.
  fresh: T | null;
};

const hasSentences = (text: Pick<TodayCandidate, 'incompleteReason'>) => text.incompleteReason !== 'sentences';

// D5 a D7: o mais recente por "Estudados recentemente", fora arquivados e concluídos. Sem estudo nenhum, "start" com o
// mais novo que tenha frases (spec 4.1, D6); os outros só existem quando o destaque é "continue" e têm estudo.
export function pickToday<T extends TodayCandidate>(texts: readonly T[]): TodayPick<T> {
  const candidates = sortTexts(
    texts.filter((text) => !text.archived && text.phase !== 'done'),
    'studied',
  );
  const [first, ...rest] = candidates;
  if (first === undefined) return { focus: null, others: [], fresh: null };
  // Sem estudo, a ordem é a do cadastro: o primeiro com frases é o mais novo deles.
  if (first.lastStudiedAt === null) {
    return { focus: { kind: 'start', text: candidates.find(hasSentences) ?? first }, others: [], fresh: null };
  }
  return {
    focus: { kind: 'continue', text: first },
    others: rest.filter((text) => text.lastStudiedAt !== null).slice(0, OTHERS_LIMIT),
    fresh: rest.find((text) => text.lastStudiedAt === null && hasSentences(text)) ?? null,
  };
}

// D8: a revisão é a playlist da fase Concluído; a chave dela é o `origin` da fila no motor.
export const REVIEW_CRITERION: Criterion = { ...EMPTY_CRITERION, mode: 'phase', phases: ['done'] };

export function reviewOrigin(): string {
  return criterionKey(REVIEW_CRITERION);
}

export function modeOf(phase: TextSummary['phase']): StudyMode {
  return primaryMode(phase);
}

// O que a leitura da Hoje devolve (design 2.1): uma visão do dia, não uma entidade.
export type TodayText = {
  textId: string;
  number: number;
  title: string;
  phase: Phase;
  listens: number;
  sentenceCount: number;
  // `null` sem áudio pronto.
  durationMs: number | null;
};

export type TodayOther = Pick<TodayText, 'textId' | 'number' | 'title' | 'phase' | 'listens'>;

export type TodayFresh = Pick<TodayText, 'textId' | 'number' | 'title' | 'phase' | 'sentenceCount' | 'durationMs'>;

export type TodayReviewItem = { textId: string; number: number; variantId: string; durationMs: number };

export type TodayData = GoalPanel & {
  status: 'ok';
  nowIso: string;
  timezone: Timezone;
  hasTexts: boolean;
  focus: { kind: 'continue' | 'start'; text: TodayText } | null;
  others: TodayOther[];
  // O texto novo da seção "Começar" (spec 4.1, D4); `null` sem candidato ou quando ele já é o destaque.
  fresh: TodayFresh | null;
  // Os cards para hoje, como "Todos" na aba Cards; `null` sem nenhum (spec 4.1, D1 e D3).
  cards: { newCount: number; reviewCount: number } | null;
  review: { items: TodayReviewItem[]; playbackRate: number } | null;
};
