import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { type HeatDay, type HeatLevel, HeatMap } from './heat-map';

afterEach(cleanup);

// Três semanas, a última só até terça.
const DAYS: HeatDay[] = Array.from({ length: 16 }, (_, index) => ({
  key: `d${index}`,
  level: (index % 5) as HeatLevel,
  tip: { title: `dia ${index}`, text: index % 5 === 4 ? '24 min · meta batida' : '5 min' },
}));
const map = (goalMark = true) => (
  <HeatMap label="Dias estudados" months={['mar', '', '']} days={DAYS} goalMark={goalMark} />
);
const tip = (container: HTMLElement) => container.querySelector('[data-chart-tip]')?.textContent ?? null;
const cells = (container: HTMLElement) => [...container.querySelectorAll('[data-level]')];

it('de lado anda uma semana e na vertical um dia, sem passar de hoje', async () => {
  const user = userEvent.setup();
  const { container } = render(map());
  await user.tab();
  await user.keyboard('{ArrowUp}');
  expect(tip(container)).toContain('dia 15');
  await user.keyboard('{ArrowUp}');
  expect(tip(container)).toContain('dia 14');
  await user.keyboard('{ArrowLeft}');
  expect(tip(container)).toContain('dia 7');
  await user.keyboard('{ArrowDown}{ArrowRight}');
  expect(tip(container)).toContain('dia 15');
  expect(cells(container)[15]?.hasAttribute('data-active')).toBe(true);
});

it('o toque escolhe o dia', () => {
  const { container } = render(map());
  fireEvent.pointerDown(cells(container)[9] as Element, { pointerType: 'touch' });
  expect(tip(container)).toBe('dia 924 min · meta batida');
});

it('só a meta batida leva o ponto; com tag não há ponto nem legenda', () => {
  const marked = (container: HTMLElement) =>
    cells(container)
      .filter((cell) => cell.className.includes('after:bg-primary-foreground'))
      .map((cell) => cell.getAttribute('data-level'));
  const { container, rerender } = render(map());
  expect(marked(container)).toEqual(['4', '4', '4']);
  expect(screen.getByText('meta batida')).toBeTruthy();
  rerender(map(false));
  expect(marked(container)).toEqual([]);
  expect(container.querySelector('[data-mark-legend]')).toBeNull();
});

it('a tabela tem só os dias que já chegaram, e o resto das 3 semanas fica tracejado', () => {
  const { container } = render(map());
  const table = screen.getByRole('table', { name: 'Dias estudados' });
  expect(within(table).getAllByRole('row')).toHaveLength(DAYS.length + 1);
  expect(container.querySelectorAll('i.border-dashed')).toHaveLength(21 - DAYS.length);
});

it('o HTML do servidor não leva style e a tela passa no axe', async () => {
  expect(renderToString(map())).not.toMatch(/ style=/);
  const { container } = render(map());
  expect(await axeViolations(container)).toEqual([]);
});
