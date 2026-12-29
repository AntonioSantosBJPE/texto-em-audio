import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { getHardCount, getReviewDeck } from './cards.server';
import { deckCard, renderCards, reviewDeck } from './cards-test-utils';

vi.mock('./cards.server', () => ({ getReviewDeck: vi.fn(), getHardCount: vi.fn(), recordReview: vi.fn() }));

const line = () => screen.getByRole('link', { name: /^Frases difíceis/ }) as HTMLAnchorElement;
const count = (value: number) => vi.mocked(getHardCount).mockResolvedValue({ status: 'ok', count: value });

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(getHardCount).mockReset();
  vi.mocked(getReviewDeck).mockResolvedValue(reviewDeck([deckCard()]));
});
afterEach(cleanup);

describe('4.4: a linha das frases difíceis em Cards', () => {
  it('leva à lista e mostra quantas são, sem violação de axe', async () => {
    count(12);
    const { container } = await renderCards();
    await waitFor(() => expect(line().textContent).toBe('Frases difíceis12'));
    expect(line().pathname).toBe('/cards/dificeis');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem nenhuma diz "nenhuma agora"', async () => {
    count(0);
    await renderCards();
    await waitFor(() => expect(line().textContent).toBe('Frases difíceisnenhuma agora'));
  });

  it.each([
    ['falha', () => vi.mocked(getHardCount).mockRejectedValue(new Error('rede fora'))],
    ['demora', () => vi.mocked(getHardCount).mockReturnValue(new Promise(() => undefined))],
  ])('com a quantidade em %s fica só o link, e a tela segue inteira', async (_case, serve) => {
    serve();
    await renderCards();
    expect(await screen.findByRole('link', { name: 'Revisar 1 card' })).toBeDefined();
    await waitFor(() => expect(getHardCount).toHaveBeenCalled());
    expect(line().textContent).toBe('Frases difíceis');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sem cards não há linha', async () => {
    count(3);
    vi.mocked(getReviewDeck).mockResolvedValue(reviewDeck([]));
    await renderCards();
    expect(await screen.findByText('Você ainda não tem cards.')).toBeDefined();
    expect(screen.queryByRole('link', { name: /Frases difíceis/ })).toBeNull();
  });
});
