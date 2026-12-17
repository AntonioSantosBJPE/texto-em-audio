import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProgressBar } from './progress-bar';

afterEach(cleanup);

it('a barra leva valor e máximo no <progress> e o nome por aria-label', () => {
  render(<ProgressBar aria-label="Envio do áudio" value={14} max={20} />);
  const bar = screen.getByRole('progressbar', { name: 'Envio do áudio' }) as HTMLProgressElement;
  expect(bar.value).toBe(14);
  expect(bar.max).toBe(20);
  expect(bar.hasAttribute('style')).toBe(false);
});

it('aria-hidden tira a barra da árvore de acessibilidade', () => {
  const { container } = render(<ProgressBar aria-hidden value={1} max={3} />);
  expect(container.querySelector('progress')?.getAttribute('aria-hidden')).toBe('true');
  expect(screen.queryByRole('progressbar')).toBeNull();
});

it('a classe de quem usa soma às da barra, que ficam', () => {
  const { container } = render(<ProgressBar value={0} max={1} className="mt-1.5" />);
  const classes = container.querySelector('progress')?.className ?? '';
  expect(classes).toContain('mt-1.5');
  expect(classes).toContain('rounded-full');
  expect(classes).toContain('bg-muted');
});
