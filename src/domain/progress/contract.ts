// O que `getProgress` devolve (spec 3.1, design 2.1). Todo dia é "AAAA-MM-DD" no fuso de Ajustes.
import type { Phase } from '../texts';

export const PERIODS = ['7d', '30d', '90d', 'tudo'] as const;
export type Period = (typeof PERIODS)[number];

export type ProgressInput = { tag?: string | undefined };

// Um dia com alguma coisa. Com tag, só o que é dos textos dela.
export type DayStats = {
  day: string;
  // Segundos de estudo das sessões que começaram no dia.
  seconds: number;
  listens: number;
  audioMs: number;
  // Cards: respostas sem o estudo livre; `firsts` e `correct` são a base do acerto (regra da 2.1c).
  answers: number;
  firsts: number;
  correct: number;
};

export type GoalChange = { day: string; from: number; to: number };
// `changes` na ordem em que aconteceram; `current` é a meta de Ajustes.
export type GoalHistory = { current: number; changes: readonly GoalChange[] };

export type TopText = { textId: string; number: number; title: string; phase: Phase; listens: number };

export type KnownPoint = { day: string; known: number };

export type ProgressData = {
  status: 'ok';
  today: string;
  // A tag aplicada; `null` é o Geral, inclusive quando a pedida não existe.
  tag: string | null;
  // Da que tem mais textos para a que tem menos, empate pelo nome.
  tags: { name: string; texts: number }[];
  // A conta tem alguma sessão, escuta ou resposta, em qualquer tag (D19).
  hasActivity: boolean;
  goal: GoalHistory;
  // Esparso, todo o histórico, por dia crescente.
  days: DayStats[];
  top: Record<Period, TopText[]>;
  // `series` por dia crescente, do primeiro dia do histórico; dia que falta repete o anterior. `percent` é o das palavras
  // da tag (D12 da 2.2), `null` sem palavra que conte.
  words: { now: number; percent: number | null; series: KnownPoint[] };
  // Situação de hoje (D10).
  texts: Record<Phase, number>;
  cards: { total: number; mature: number };
};
