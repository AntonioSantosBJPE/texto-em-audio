import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardStats } from '@/domain/card-stats';
import type { DeckText } from '@/domain/review-queue';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { getReviewQueue } from '@/shared/review/review-queue';
import { deckCard, pendingAnswer, renderCards, reviewDeck } from './cards-test-utils';

const server = vi.hoisted(() => ({
  getReviewDeck: vi.fn(),
  recordReview: vi.fn(),
  getCardStats: vi.fn(),
}));
vi.mock('./cards.server', () => server);

const stats: CardStats = { status: 'ok', total: 212, mature: 140, retention: 87, nextDays: [13, 8, 16, 0, 11, 9] };
const textOf = (number: number): DeckText => ({
  textId: newId(),
  number,
  title: `Texto ${number}`,
  phase: 'practicing',
  tags: [],
  // Diferente do que há para hoje: "por texto" não é a contagem do estudo livre.
  free: number * 10,
});
// O texto `n` tem `n` cards para hoje, todos já agendados.
const textsUpTo = (last: number) => Array.from({ length: last }, (_, at) => textOf(at + 1));
const cardsOf = (texts: DeckText[]) =>
  texts.flatMap((text) =>
    Array.from({ length: text.number }, () =>
      deckCard({ reps: 2, textId: text.textId, textNumber: text.number, textTitle: text.title }),
    ),
  );
const serve = (last = 2) => {
  const texts = textsUpTo(last);
  const cards = cardsOf(texts);
  server.getReviewDeck.mockResolvedValue(reviewDeck(cards, { texts }));
  return cards;
};
// O dia do baralho dos testes é uma quarta.
const bars = async () =>
  within(await screen.findByRole('region', { name: 'Próximos 7 dias' }))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.sr-only')?.textContent);

beforeEach(() => {
  localStorage.clear();
  server.getCardStats.mockResolvedValue(stats);
  server.recordReview.mockRejectedValue(new Error('rede'));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('2.1c C-07: números na tela Cards', () => {
  it('mostra os números, os 7 dias em texto e "hoje" sem o limite', async () => {
    const texts = textsUpTo(2);
    server.getReviewDeck.mockResolvedValue(
      reviewDeck(cardsOf(texts), { texts, limits: { newPerDay: 20, reviewsPerDay: 1, newOrder: 'mixed' } }),
    );
    const { container } = await renderCards();
    expect(await bars()).toEqual([
      'hoje: 3 cards',
      'quinta-feira: 13 cards',
      'sexta-feira: 8 cards',
      'sábado: 16 cards',
      'domingo: 0 cards',
      'segunda-feira: 11 cards',
      'terça-feira: 9 cards',
    ]);
    expect(screen.getByText('87%').closest('li')?.textContent).toBe('87% acerto 30d');
    expect(screen.getByText('212').closest('li')?.textContent).toBe('212 cards');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem resposta mostra "—" e o porquê', async () => {
    serve();
    server.getCardStats.mockResolvedValue({ ...stats, retention: null });
    await renderCards();
    expect((await screen.findByText('—')).closest('li')?.textContent).toBe('— acerto 30d');
    expect(screen.getByText('O acerto aparece quando um card voltar pela segunda vez.')).toBeTruthy();
  });

  it('resposta ainda no aparelho já sai de "hoje", como na contagem da revisão', async () => {
    const [, second] = serve();
    if (!second) throw new Error('sem card');
    const userId = newId();
    await renderCards(userId);
    expect((await bars())[0]).toBe('hoje: 3 cards');
    getReviewQueue()?.put(pendingAnswer(second));
    await waitFor(async () => expect((await bars())[0]).toBe('hoje: 2 cards'));
    expect(screen.getByRole('link', { name: 'Revisar 2 cards' })).toBeTruthy();
  });

  it('D20: a resposta só no aparelho também tira o irmão da frase de "hoje"', async () => {
    const sentenceId = newId();
    const heard = deckCard({ reps: 2, sentenceId, kind: 'listening', hasAudio: true, startMs: 0, endMs: 1000 });
    const read = deckCard({ reps: 2, sentenceId, hasAudio: true, startMs: 0, endMs: 1000 });
    server.getReviewDeck.mockResolvedValue(reviewDeck([heard, read]));
    await renderCards(newId());
    expect((await bars())[0]).toBe('hoje: 1 card');
    getReviewQueue()?.put(pendingAnswer(heard));
    await waitFor(async () => expect((await bars())[0]).toBe('hoje: 0 cards'));
  });

  it('resposta entregue relê os números sem recarregar a página', async () => {
    const [, second] = serve();
    if (!second) throw new Error('sem card');
    await renderCards(newId());
    expect(await screen.findByText('212')).toBeTruthy();
    server.getCardStats.mockResolvedValue({ ...stats, total: 213 });
    server.recordReview.mockResolvedValue({ status: 'recorded' });
    getReviewQueue()?.put(pendingAnswer(second));
    expect(await screen.findByText('213')).toBeTruthy();
  });

  it('por texto: do maior ao menor, 5 à vista, "Ver todos" foca o sexto e tocar aplica o escopo', async () => {
    serve(7);
    const { router } = await renderCards();
    const byText = within(await screen.findByRole('region', { name: 'Para hoje, por texto' }));
    const rows = () => byText.getAllByRole('button', { name: /^0\d\d Texto/ }).map((row) => row.textContent);
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(rows()[0]).toBe('007 Texto 7 7 cards');
    fireEvent.click(byText.getByRole('button', { name: 'Ver todos os 7 textos' }));
    expect(rows()).toHaveLength(7);
    expect(document.activeElement?.textContent).toBe('002 Texto 2 2 cards');
    fireEvent.click(screen.getByRole('button', { name: /^003 Texto 3/ }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Revisar 3 cards' })).toBeTruthy());
    expect(router.state.location.search).toEqual({ textos: 3 });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Revisão de hoje' })));
  });

  it('falhando, a revisão e o "por texto" continuam, e tentar de novo traz os números', async () => {
    serve();
    server.getCardStats.mockRejectedValueOnce(new Error('rede'));
    await renderCards();
    expect(await screen.findByText('Não foi possível carregar os números.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Revisar 3 cards' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^002 Texto 2/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('212')).toBeTruthy();
  });

  const retryByKeyboard = async () => {
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    return retry;
  };

  it('tentar de novo que falha outra vez mantém o foco no botão', async () => {
    serve();
    server.getCardStats.mockRejectedValueOnce(new Error('rede'));
    const again = deferred<CardStats>();
    server.getCardStats.mockReturnValueOnce(again.promise);
    await renderCards();
    const retry = await retryByKeyboard();
    await waitFor(() => expect(retry.getAttribute('aria-disabled')).toBe('true'));
    expect(document.activeElement).toBe(retry);
    again.reject(new Error('rede'));
    await waitFor(() => expect(retry.getAttribute('aria-disabled')).toBeNull());
    expect(document.activeElement).toBe(retry);
  });

  it('tentar de novo que carrega leva o foco aos números', async () => {
    serve();
    server.getCardStats.mockRejectedValueOnce(new Error('rede'));
    await renderCards();
    await retryByKeyboard();
    expect(await screen.findByText('212')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Números' })));
  });

  it('demorando, a tela não espera por eles', async () => {
    serve();
    server.getCardStats.mockReturnValue(new Promise(() => undefined));
    await renderCards();
    expect(await screen.findByRole('status', { name: 'Carregando os números' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Revisar 3 cards' })).toBeTruthy();
  });
});
