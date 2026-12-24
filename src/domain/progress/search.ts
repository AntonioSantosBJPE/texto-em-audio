// Período, agrupamento e tag na URL (spec 3.1, D2 e C-03): valor inválido cai no padrão e só o que difere dele entra.
import { asSearchTerm } from '../text-list';
import { PERIODS, type Period } from './contract';

export type Grouping = 'day' | 'week' | 'month';
export type ChosenGrouping = 'day' | 'week';

export type ProgressFilters = { period: Period; grouping: ChosenGrouping | null; tag: string | null };
export type ProgressSearchParams = { periodo?: string; por?: string; tag?: string };

export const DEFAULT_PERIOD: Period = '30d';

const GROUPING_PARAMS: Record<ChosenGrouping, string> = { day: 'dia', week: 'semana' };

// D9: o que abre sem escolha. Em "Tudo" não há escolha.
export const defaultGrouping = (period: Period): ChosenGrouping =>
  period === '7d' || period === '30d' ? 'day' : 'week';

const chosen = (period: Period, grouping: ChosenGrouping | null) =>
  period === 'tudo' || grouping === defaultGrouping(period) ? null : grouping;

export function parseProgressSearch(raw: Record<string, unknown>): ProgressFilters {
  const period = PERIODS.find((item) => item === raw.periodo) ?? DEFAULT_PERIOD;
  const grouping = (['day', 'week'] as const).find((item) => GROUPING_PARAMS[item] === raw.por) ?? null;
  const tag = asSearchTerm(raw.tag).trim();
  return { period, grouping: chosen(period, grouping), tag: tag === '' ? null : tag };
}

export function progressSearchParams(filters: ProgressFilters): ProgressSearchParams {
  const params: ProgressSearchParams = {};
  if (filters.period !== DEFAULT_PERIOD) params.periodo = filters.period;
  const grouping = chosen(filters.period, filters.grouping);
  if (grouping !== null) params.por = GROUPING_PARAMS[grouping];
  if (filters.tag !== null) params.tag = filters.tag;
  return params;
}
