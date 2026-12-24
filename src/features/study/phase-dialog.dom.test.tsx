import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/lib/test/deferred';
import { PhaseDialog } from './phase-dialog';
import type { PhaseChangeOutcome } from './use-phase-change';

afterEach(cleanup);

it('2.1f: tentar de novo no painel de fase mantém o foco no botão, com uma tentativa só', async () => {
  const attempts: ReturnType<typeof deferred<PhaseChangeOutcome>>[] = [];
  const change = vi.fn(() => {
    const attempt = deferred<PhaseChangeOutcome>();
    attempts.push(attempt);
    return attempt.promise;
  });
  render(
    <PhaseDialog open from="practicing" change={change} onDone={() => {}} onClose={() => {}} returnFocusTo="nada" />,
  );
  await userEvent.click(screen.getAllByRole('radio')[0] as HTMLElement);
  await userEvent.click(screen.getByRole('button', { name: /^Mudar para/ }));
  await act(async () => attempts[0]?.resolve({ status: 'failed' } as PhaseChangeOutcome));
  const retry = screen.getByRole('button', { name: 'Tentar de novo' });
  retry.focus();
  const message = () => screen.getByRole('alert').querySelector('span:not([aria-hidden])');
  const first = message();
  await userEvent.keyboard('{Enter}{Enter}');
  // Durante a tentativa o texto sai do que o leitor de tela lê, para a volta dele ser novidade.
  expect(message()).toBeNull();
  expect(change).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBe(retry);
  expect(document.activeElement).toBe(retry);
  await act(async () => attempts[1]?.resolve({ status: 'failed' } as PhaseChangeOutcome));
  await waitFor(() => expect(retry.getAttribute('aria-disabled')).toBeNull());
  expect(document.activeElement).toBe(retry);
  expect(message()?.textContent).toBe('Não foi possível mudar a fase. Confira a conexão.');
  expect(message()).not.toBe(first);
});
