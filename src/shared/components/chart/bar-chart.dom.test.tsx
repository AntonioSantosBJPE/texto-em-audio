import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { BarChart, type BarColumn } from './bar-chart';
import { niceTop } from './scale';

afterEach(cleanup);

const column = (day: number, value: number, goal?: number): BarColumn => ({
  key: `d${day}`,
  label: `${day} mar`,
  value,
  tone: goal !== undefined && value >= goal ? 'hit' : 'miss',
  goal,
  tip: { title: `${day} de março`, text: `${value}min` },
});
const COLUMNS = [column(8, 15, 15), column(9, 0, 15), column(10, 30, 20), column(11, 10, 20)];
const chart = (columns: readonly BarColumn[] = COLUMNS) => (
  <BarChart label="Tempo de estudo" columns={columns} format={(value) => `${value}min`} />
);
const tip = (container: HTMLElement) => container.querySelector('[data-chart-tip]')?.textContent ?? null;
const frame = () => screen.getByRole('group', { name: /Tempo de estudo/ });

it('as setas andam coluna a coluna a partir da mais nova, Home e End vão às pontas e Esc fecha', async () => {
  const user = userEvent.setup();
  const { container } = render(chart());
  await user.tab();
  expect(document.activeElement).toBe(frame());
  expect(tip(container)).toBeNull();
  await user.keyboard('{ArrowLeft}');
  expect(tip(container)).toBe('11 de março10min');
  expect(screen.getByRole('status').textContent).toBe('11 de março: 10min');
  await user.keyboard('{ArrowLeft}');
  expect(tip(container)).toBe('10 de março30min');
  await user.keyboard('{Home}{ArrowLeft}');
  expect(tip(container)).toBe('8 de março15min');
  await user.keyboard('{End}{ArrowRight}');
  expect(tip(container)).toBe('11 de março10min');
  await user.keyboard('{Escape}');
  expect(tip(container)).toBeNull();
});

it('seta com Alt fica para o navegador', () => {
  const { container } = render(chart());
  expect(fireEvent.keyDown(frame(), { key: 'ArrowLeft', altKey: true })).toBe(true);
  expect(tip(container)).toBeNull();
});

it('o toque escolhe a coluna, mesmo vazia, e o balão fica quando o dedo sai; o foco saindo fecha', () => {
  const { container } = render(chart());
  const empty = container.querySelector('[data-index="1"] rect') as Element;
  fireEvent.pointerDown(empty, { pointerType: 'touch' });
  fireEvent.pointerLeave(frame(), { pointerType: 'touch' });
  expect(tip(container)).toBe('9 de março0min');
  // Só o teclado anuncia: o balão do ponteiro é visual.
  expect(screen.getByRole('status').textContent).toBe('');
  fireEvent.blur(frame());
  expect(tip(container)).toBeNull();
});

it('o mouse mostra o balão ao passar e tira ao sair', () => {
  const { container } = render(chart());
  fireEvent.pointerMove(container.querySelector('[data-index="2"] rect') as Element, { pointerType: 'mouse' });
  expect(tip(container)).toBe('10 de março30min');
  fireEvent.pointerLeave(frame(), { pointerType: 'mouse' });
  expect(tip(container)).toBeNull();
});

it('quando os dados encolhem, o ponto que não existe mais some', async () => {
  const user = userEvent.setup();
  const { container, rerender } = render(chart());
  await user.tab();
  await user.keyboard('{End}');
  rerender(chart(COLUMNS.slice(0, 2)));
  expect(tip(container)).toBeNull();
});

it('a tabela tem uma linha por coluna, com o mesmo texto do balão', () => {
  render(chart());
  const rows = within(screen.getByRole('table', { name: 'Tempo de estudo' }))
    .getAllByRole('row')
    .slice(1);
  expect(rows.map((row) => row.textContent)).toEqual([
    '8 de março15min',
    '9 de março0min',
    '10 de março30min',
    '11 de março10min',
  ]);
});

it('a meta desce em degraus, com o valor atual fora do desenho e o antigo no eixo', () => {
  const { container } = render(chart());
  const runs = [...container.querySelectorAll('[data-goal]')];
  expect(runs.map((run) => run.getAttribute('data-goal'))).toEqual(['15', '20']);
  const [first, second] = runs.map((run) => run.querySelectorAll('line'));
  expect(first?.length).toBe(1);
  expect(first?.[0]?.getAttribute('x2')).toBe('50%');
  // O degrau liga a altura antiga à nova no meio do gráfico.
  expect(second?.[1]?.getAttribute('x1')).toBe('50%');
  expect(second?.[1]?.getAttribute('y1')).toBe(first?.[0]?.getAttribute('y1'));
  expect(second?.[1]?.getAttribute('y2')).toBe(second?.[0]?.getAttribute('y1'));
  const labels = [...container.querySelectorAll('text')].map((text) => text.textContent);
  expect(labels).toContain('meta');
  expect(labels).toContain('20min');
  expect(labels).toContain('15min');
});

it('sem meta não há linha; coluna vazia não desenha barra e a altura segue o valor', () => {
  const { container } = render(chart([column(1, 40), column(2, 0), column(3, 10)]));
  expect(container.querySelector('[data-goal]')).toBeNull();
  const bars = [...container.querySelectorAll('[data-bar]')];
  expect(bars.map((bar) => bar.getAttribute('height'))).toEqual(['100%', '25%']);
});

it('o eixo arredonda o topo pelos passos, e além deles pelo último', () => {
  expect(niceTop(33, [10, 30, 60])).toBe(40);
  expect(niceTop(189, [10, 30, 60])).toBe(240);
  expect(niceTop(1000, [10, 30, 60])).toBe(1200);
  expect(niceTop(0, [10, 30])).toBe(10);
});

it('o HTML do servidor não leva style e a tela passa no axe', async () => {
  expect(renderToString(chart())).not.toMatch(/ style=/);
  const { container } = render(chart());
  expect(await axeViolations(container)).toEqual([]);
});
