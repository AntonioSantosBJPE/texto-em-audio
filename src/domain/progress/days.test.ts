import { describe, expect, it } from 'vitest';
import { localDay } from '../timezones';
import type { GoalHistory } from './contract';
import { addDays, goalMet, goalOn, periodStart, streaks, weekStart } from './days';

const HISTORY: GoalHistory = {
  current: 30,
  changes: [
    { day: '2027-03-10', from: 15, to: 45 },
    { day: '2027-03-10', from: 45, to: 20 },
    { day: '2027-03-15', from: 20, to: 30 },
  ],
};
const studied = (day: string, minutes: number) => ({ day, seconds: minutes * 60 });

describe('C-01: dias, meta e ofensiva', () => {
  it('conta o período com hoje dentro', () => {
    expect(periodStart('2027-03-24', '7d')).toBe('2027-03-18');
    expect(periodStart('2027-03-24', '30d')).toBe('2027-02-23');
    expect(periodStart('2027-03-24', '90d')).toBe('2026-12-25');
    expect(periodStart('2027-03-24', 'tudo')).toBeNull();
  });

  it('começa a semana na segunda, inclusive no domingo e na virada do ano', () => {
    expect(weekStart('2027-03-22')).toBe('2027-03-22');
    expect(weekStart('2027-03-28')).toBe('2027-03-22');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('julga cada dia pela meta que valia no fim dele (D7)', () => {
    expect(goalOn('2027-03-09', HISTORY)).toBe(15);
    expect(goalOn('2027-03-10', HISTORY)).toBe(20);
    expect(goalOn('2027-03-14', HISTORY)).toBe(20);
    expect(goalOn('2027-03-15', HISTORY)).toBe(30);
    expect(goalOn('2027-03-09', { current: 30, changes: [] })).toBe(30);
  });

  it('bate a meta no segundo exato', () => {
    expect(goalMet(1199, 20)).toBe(false);
    expect(goalMet(1200, 20)).toBe(true);
  });

  const flat: GoalHistory = { current: 20, changes: [] };
  const past = [studied('2027-03-01', 20), studied('2027-03-02', 20), studied('2027-03-03', 20)];
  const recent = [studied('2027-03-22', 20), studied('2027-03-23', 25)];

  it('hoje sem estudo, ou abaixo da meta, não quebra a ofensiva; bater soma (D8)', () => {
    expect(streaks([...past, ...recent], flat, '2027-03-24')).toEqual({ current: 2, longest: 3 });
    expect(streaks([...recent, studied('2027-03-24', 19)], flat, '2027-03-24').current).toBe(2);
    expect(streaks([...recent, studied('2027-03-24', 20)], flat, '2027-03-24').current).toBe(3);
  });

  it('um dia sem a meta quebra, e o dia que chega atrasado refaz', () => {
    expect(streaks(past, flat, '2027-03-05').current).toBe(0);
    const late = [...past, studied('2027-03-04', 20)];
    expect(streaks(late, flat, '2027-03-05')).toEqual({ current: 4, longest: 4 });
  });

  it('sessão datada de amanhã (relógio adiantado) não conta ainda', () => {
    const days = [...recent, studied('2027-03-24', 20), studied('2027-03-25', 20)];
    expect(streaks(days, flat, '2027-03-24')).toEqual({ current: 3, longest: 3 });
  });

  it('a meta que mudou vale para a ofensiva', () => {
    const days = [studied('2027-03-09', 16), studied('2027-03-10', 20), studied('2027-03-11', 16)];
    expect(streaks(days, HISTORY, '2027-03-11')).toEqual({ current: 2, longest: 2 });
  });

  it('na virada do dia, cada fuso põe a sessão no seu dia', () => {
    const at = '2027-03-10T03:30:00.000Z';
    expect(localDay(at, 'America/Noronha')).toBe('2027-03-10');
    expect(localDay(at, 'America/Recife')).toBe('2027-03-10');
    expect(localDay(at, 'America/Manaus')).toBe('2027-03-09');
    expect(localDay(at, 'America/Rio_Branco')).toBe('2027-03-09');
    expect(addDays('2027-03-09', 1)).toBe('2027-03-10');
  });
});
