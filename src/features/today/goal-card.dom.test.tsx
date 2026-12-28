import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { goalPanel } from '@/domain/today';
import { axeViolations } from '@/shared/lib/test/axe';
import { GoalCard } from './goal-card';

// Quarta-feira: segunda e terça passadas, quinta a domingo por vir.
const TODAY = '2026-12-09';
const day = (back: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);

// `met` dias atrás com a meta batida (1 = ontem), mais os minutos de hoje.
function card(met: number[], minutesToday: number) {
  const days = [
    ...met.map((back) => ({ day: day(back), seconds: 25 * 60 })),
    { day: TODAY, seconds: minutesToday * 60 },
  ];
  const panel = goalPanel(days, { current: 20, changes: [] }, TODAY);
  return render(<GoalCard {...panel} />);
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const week = () => screen.getByRole('img', { name: /^Esta semana/ });
const states = () => [...week().querySelectorAll('[data-state]')].map((box) => box.getAttribute('data-state'));
const text = () => document.body.textContent ?? '';

afterEach(cleanup);

describe('C-02: card da meta', () => {
  it('sem ofensiva: "0 dias" e o convite, com o recorde antigo', () => {
    card(range(5, 8), 6);
    expect(text()).toContain('0 dias');
    expect(screen.getByText('Bata a meta hoje para começar.')).toBeTruthy();
    expect(screen.getByText('Recorde: 4 dias')).toBeTruthy();
    expect(screen.getByText('faltam 14 min')).toBeTruthy();
  });

  it('1 dia: tudo no singular', () => {
    card([1], 6);
    expect(text()).toContain('1 dia');
    expect(screen.getByText('seguido batendo a meta')).toBeTruthy();
    expect(screen.getByText('Recorde: 1 dia')).toBeTruthy();
  });

  it('12 dias: ofensiva, semana e o equivalente em texto das duas ondas', () => {
    card(range(1, 12), 14);
    expect(text()).toContain('12 dias');
    expect(screen.getByText('seguidos batendo a meta')).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'Últimos 30 dias: meta batida em 12. Hoje, 14 de 20 minutos.' }),
    ).toBeTruthy();
    const phone = screen.getByRole('img', { name: 'Últimos 14 dias: meta batida em 12. Hoje, 14 de 20 minutos.' });
    expect(phone.querySelectorAll('rect')).toHaveLength(14);
    expect(states()).toEqual([
      'meta batida',
      'meta batida',
      'hoje, meta por bater',
      'ainda por vir',
      'ainda por vir',
      'ainda por vir',
      'ainda por vir',
    ]);
  });

  it('meta batida: conta hoje na ofensiva e na semana, sem "faltam"', () => {
    card(range(1, 12), 20);
    expect(screen.getByText('Meta do dia batida')).toBeTruthy();
    expect(screen.queryByText(/faltam/)).toBeNull();
    expect(text()).toContain('13 dias');
    expect(states()[2]).toBe('hoje, meta batida');
  });

  it('conta nova: sem recorde, semana sem nada batido', () => {
    card([], 0);
    expect(screen.queryByText(/Recorde/)).toBeNull();
    expect(screen.getByRole('img', { name: /^Últimos 30 dias: meta batida em 0\./ })).toBeTruthy();
    expect(states().slice(0, 2)).toEqual(['meta não batida', 'meta não batida']);
  });

  it('não tem violação de axe nem `style`', async () => {
    const { container } = card(range(1, 12), 14);
    expect(await axeViolations(container)).toEqual([]);
    expect(container.querySelector('[style]')).toBeNull();
  });
});
