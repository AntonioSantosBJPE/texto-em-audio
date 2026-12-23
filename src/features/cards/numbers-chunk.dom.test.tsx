import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CardStats } from '@/domain/card-stats';
import { deferred } from '@/shared/lib/test/deferred';
import { deckCard, renderCards, reviewDeck } from './cards-test-utils';

const server = vi.hoisted(() => ({ getReviewDeck: vi.fn(), recordReview: vi.fn(), getCardStats: vi.fn() }));
vi.mock('./cards.server', () => server);

const stats: CardStats = { status: 'ok', total: 212, mature: 96, retention: 87, nextDays: [18, 9, 26, 12, 7, 15] };

// O pedaço dos números, que o teste faz falhar, demorar e chegar. Cada `doMock` vale para as importações seguintes.
function chunk() {
  const attempts: ReturnType<typeof deferred<void>>[] = [];
  vi.doMock('./numbers-panel', async (importOriginal) => {
    const attempt = deferred<void>();
    attempts.push(attempt);
    await attempt.promise;
    return await importOriginal();
  });
  return attempts;
}

const activeElement = () => document.activeElement;
const button = () => screen.findByRole('button', { name: 'Tentar de novo' });

async function openFailed() {
  server.getReviewDeck.mockResolvedValue(reviewDeck([deckCard()], { totalCards: 1 }));
  server.getCardStats.mockResolvedValue(stats);
  const attempts = chunk();
  await renderCards();
  await waitFor(() => expect(attempts).toHaveLength(1));
  attempts[0]?.reject(new Error('rede'));
  const retry = await button();
  retry.focus();
  return { attempts, retry };
}

afterEach(() => {
  cleanup();
  vi.doUnmock('./numbers-panel');
});

describe('2.1c C-07: falha no carregamento do pedaço dos números', () => {
  it('tentar de novo faz uma tentativa só, mantém o foco se falha e o leva aos números se carrega', async () => {
    const { attempts, retry } = await openFailed();
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    await waitFor(() => expect(attempts).toHaveLength(2));
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    expect(activeElement()).toBe(retry);

    attempts[1]?.reject(new Error('rede'));
    await waitFor(() => expect(retry.getAttribute('aria-disabled')).toBeNull());
    expect(activeElement()).toBe(retry);
    expect(attempts).toHaveLength(2);

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(attempts).toHaveLength(3));
    attempts[2]?.resolve();
    expect(await screen.findByText('212')).toBeTruthy();
    await waitFor(() => expect(activeElement()).toBe(screen.getByRole('region', { name: 'Números' })));
  });

  it('quem saiu do botão não é puxado de volta', async () => {
    const { attempts, retry } = await openFailed();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(attempts).toHaveLength(2));
    retry.blur();
    await Promise.resolve();
    attempts[1]?.resolve();
    expect(await screen.findByText('212')).toBeTruthy();
    expect(activeElement()).toBe(document.body);
  });
});
