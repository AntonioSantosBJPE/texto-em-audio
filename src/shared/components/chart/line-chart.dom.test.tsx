import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { LineChart, type LinePoint } from './line-chart';

afterEach(cleanup);

const POINTS: LinePoint[] = [354, 371, 370, 412].map((value, index) => ({
  key: `d${index}`,
  label: `${index + 1} mar`,
  value,
  tip: { title: `${index + 1} de março`, text: `${value} palavras` },
}));
const chart = <LineChart label="Palavras conhecidas" points={POINTS} />;
const tip = (container: HTMLElement) => container.querySelector('[data-chart-tip]')?.textContent ?? null;

it('setas e toque escolhem o ponto, e a marca vai para a altura dele', async () => {
  const user = userEvent.setup();
  const { container } = render(chart);
  await user.tab();
  await user.keyboard('{ArrowRight}');
  expect(tip(container)).toBe('4 de março412 palavras');
  await user.keyboard('{ArrowLeft}{ArrowLeft}');
  expect(tip(container)).toBe('2 de março371 palavras');
  fireEvent.pointerDown(container.querySelector('rect[data-index="0"]') as Element, { pointerType: 'touch' });
  expect(tip(container)).toBe('1 de março354 palavras');
  const chosen = container.querySelector('[data-chosen]');
  expect(chosen?.getAttribute('cx')).toBe('0%');
  const [, y] = (container.querySelector('polyline')?.getAttribute('points') ?? '').split(' ')[0]?.split(',') ?? [];
  expect(chosen?.getAttribute('cy')).toBe(`${y}%`);
});

it('a tabela traz todos os pontos e o último valor fica escrito ao lado', () => {
  const { container } = render(chart);
  const rows = within(screen.getByRole('table', { name: 'Palavras conhecidas' })).getAllByRole('row');
  expect(rows).toHaveLength(5);
  expect([...container.querySelectorAll('text')].map((text) => text.textContent)).toContain('412');
});

it('sem pontos não desenha eixo solto; um ponto só não quebra a conta', () => {
  expect(render(<LineChart label="Vazio" points={[]} />).container.innerHTML).toBe('');
  cleanup();
  const { container } = render(<LineChart label="Um" points={POINTS.slice(0, 1)} />);
  expect(container.innerHTML).not.toContain('NaN');
});

it('o HTML do servidor não leva style e a tela passa no axe', async () => {
  expect(renderToString(chart)).not.toMatch(/ style=/);
  const { container } = render(chart);
  expect(await axeViolations(container)).toEqual([]);
});
