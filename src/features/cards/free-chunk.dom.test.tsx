import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/lib/test/deferred';
import { deckCard, renderCards, reviewDeck } from './cards-test-utils';

const server = vi.hoisted(() => ({ getReviewDeck: vi.fn(), recordReview: vi.fn(), getCardStats: vi.fn() }));
vi.mock('./cards.server', () => server);

// O pedaço do estudo livre, que o teste faz demorar, falhar e chegar.
function chunk() {
  const attempts: ReturnType<typeof deferred<void>>[] = [];
  vi.doMock('./free-panel', async (importOriginal) => {
    const attempt = deferred<void>();
    attempts.push(attempt);
    await attempt.promise;
    return await importOriginal();
  });
  return attempts;
}

async function open() {
  server.getReviewDeck.mockResolvedValue(
    reviewDeck([deckCard()], {
      totalCards: 1,
      texts: [{ textId: 't', number: 1, title: 'Oliver', tags: [], free: 2, phase: 'practicing' }],
    }),
  );
  server.getCardStats.mockResolvedValue({
    status: 'ok',
    total: 1,
    mature: 0,
    retention: null,
    nextDays: [0, 0, 0, 0, 0, 0],
  });
  const attempts = chunk();
  await renderCards();
  await waitFor(() => expect(attempts).toHaveLength(1));
  return attempts;
}

const panel = () => screen.getByRole('region', { name: 'Estudo livre' });
const retry = () => screen.findByRole('button', { name: 'Tentar de novo' });

afterEach(() => {
  cleanup();
  vi.doUnmock('./free-panel');
});

describe('estudo livre à parte', () => {
  it('o bloco fica no lugar enquanto chega e depois mostra os textos', async () => {
    const attempts = await open();
    expect(panel().getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('checkbox')).toBeNull();
    attempts[0]?.resolve();
    expect(await screen.findByRole('checkbox', { name: /Oliver/ })).toBeTruthy();
    expect(panel().getAttribute('aria-busy')).toBeNull();
  });

  it('falha: o resto segue, "Tentar de novo" mantém o foco e o leva ao bloco quando carrega', async () => {
    const attempts = await open();
    attempts[0]?.reject(new Error('rede'));
    const button = await retry();
    expect(screen.getByText('Não foi possível carregar o estudo livre.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Revisar 1 card' })).toBeTruthy();
    button.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(attempts).toHaveLength(2));
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    attempts[1]?.resolve();
    expect(await screen.findByRole('checkbox', { name: /Oliver/ })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(panel()));
  });
});
