import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ProgressSummary } from '@/domain/progress/summary';
import { ExtrasSlot } from './extras-slot';

const state = vi.hoisted(() => ({ module: null, failed: false, load: vi.fn() }));
vi.mock('@/shared/lib/use-lazy-module', () => ({ useLazyModule: () => state }));

afterEach(cleanup);

const summary = {} as ProgressSummary;

it('enquanto o pedaço não chega, guarda o lugar dos três blocos', () => {
  state.failed = false;
  render(<ExtrasSlot summary={summary} tagged={false} />);
  expect(screen.getByRole('status', { name: 'Carregando palavras, cards e mais ouvidos' }).children).toHaveLength(3);
});

it('se o pedaço falhar, avisa e tenta de novo', async () => {
  state.failed = true;
  render(<ExtrasSlot summary={summary} tagged={false} />);
  expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(state.load).toHaveBeenCalledTimes(1);
});
