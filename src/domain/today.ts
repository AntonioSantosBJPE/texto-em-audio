// Regra pura da Hoje (spec 1.11, design 3.1): a janela do dia no fuso, os minutos, a meta, o destaque e a revisão.
// Sem relógio: quem chama passa o instante.

import { primaryMode, type StudyMode } from './phase';
import { type Criterion, criterionKey, EMPTY_CRITERION } from './playlist';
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
  'number' | 'title' | 'phase' | 'archived' | 'createdAt' | 'lastStudiedAt'
>;

export type TodayPick<T extends TodayCandidate> = {
  focus: { kind: 'continue' | 'start'; text: T } | null;
  others: T[];
};

// D5 a D7: o mais recente por "Estudados recentemente", fora arquivados e concluídos. Sem estudo nenhum, "start" com o
// mais novo; os outros só existem quando o destaque é "continue" e têm estudo.
export function pickToday<T extends TodayCandidate>(texts: readonly T[]): TodayPick<T> {
  const candidates = sortTexts(
    texts.filter((text) => !text.archived && text.phase !== 'done'),
    'studied',
  );
  const [first, ...rest] = candidates;
  if (first === undefined) return { focus: null, others: [] };
  if (first.lastStudiedAt === null) return { focus: { kind: 'start', text: first }, others: [] };
  return {
    focus: { kind: 'continue', text: first },
    others: rest.filter((text) => text.lastStudiedAt !== null).slice(0, OTHERS_LIMIT),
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

export type TodayReviewItem = { textId: string; number: number; variantId: string; durationMs: number };

export type TodayData = {
  status: 'ok';
  nowIso: string;
  timezone: Timezone;
  goalMinutes: number;
  minutes: number;
  hasTexts: boolean;
  focus: { kind: 'continue' | 'start'; text: TodayText } | null;
  others: TodayOther[];
  review: { items: TodayReviewItem[]; playbackRate: number } | null;
};
