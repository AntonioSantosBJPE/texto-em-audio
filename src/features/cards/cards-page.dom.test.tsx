import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { getReviewQueue, REVIEW_QUEUE_KEY_PREFIX } from '@/shared/review/review-queue';
import { getReviewDeck, recordReview } from './cards.server';
import { deckCard, pendingAnswer, renderCards, reviewDeck } from './cards-test-utils';

vi.mock('./cards.server', () => ({ getReviewDeck: vi.fn(), getHardCount: vi.fn(), recordReview: vi.fn() }));

const serve = (deck = reviewDeck()) => vi.mocked(getReviewDeck).mockResolvedValue(deck);

describe('2.1b C-01: tela Cards', () => {
  // O `restoreAllMocks` não devolve o `setItem` do happy-dom: restaura pelo próprio espião.
  let full: { mockRestore: () => void } | undefined;
  afterEach(() => {
    cleanup();
    full?.mockRestore();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(recordReview).mockReset().mockRejectedValue(new Error('rede fora'));
  });

  it('mostra quantos são, quantos novos e leva à sessão, sem violação de axe', async () => {
    serve(reviewDeck([deckCard(), deckCard({ reps: 2 }), deckCard({ reps: 1 })]));
    const { container } = await renderCards();
    expect(await screen.findByRole('link', { name: 'Revisar 3 cards' })).toHaveProperty('pathname', '/cards/revisar');
    expect(screen.getByText('1 novo')).toBeDefined();
    expect(screen.getByText('2 revisões')).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('em dia mostra a próxima; sem marcação, a linha some', async () => {
    serve({ ...reviewDeck([]), totalCards: 4, next: { inDays: 3, count: 1 } });
    const { container, unmount } = await renderCards();
    expect(await screen.findByText('Próxima revisão: em 3 dias, 1 card.')).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
    unmount();
    serve({ ...reviewDeck([]), totalCards: 4 });
    await renderCards();
    expect(await screen.findByText('Nada para revisar agora.')).toBeDefined();
    expect(screen.queryByText(/Próxima revisão/)).toBeNull();
  });

  it('sem cards convida a ir aos textos', async () => {
    serve(reviewDeck([]));
    const { container } = await renderCards();
    expect(await screen.findByText('Você ainda não tem cards.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Ir para Textos' })).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('falha ao carregar oferece tentar de novo', async () => {
    vi.mocked(getReviewDeck).mockRejectedValue(new Error('rede fora'));
    const { container } = await renderCards();
    expect(await screen.findByText('Não foi possível carregar os cards.')).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
    serve(reviewDeck([deckCard()]));
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('link', { name: 'Revisar 1 card' })).toBeDefined();
  });

  it('C-05: o que espera a rede sai da contagem e é avisado; entregue, o baralho é relido', async () => {
    const answered = deckCard();
    const userId = newId();
    serve(reviewDeck([answered, deckCard()]));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await renderCards(userId);
    getReviewQueue()?.put(pendingAnswer(answered));
    expect(await screen.findByRole('link', { name: 'Revisar 1 card' })).toBeDefined();
    expect(screen.getByText('Sem conexão. 1 resposta será enviada quando a rede voltar.')).toBeDefined();

    const reads = vi.mocked(getReviewDeck).mock.calls.length;
    vi.mocked(recordReview).mockResolvedValue({ status: 'recorded' });
    await getReviewQueue()?.flush();
    await waitFor(() => expect(vi.mocked(getReviewDeck).mock.calls.length).toBeGreaterThan(reads));
  });

  it('C-05: a resposta entregue durante a leitura do baralho segue descontada', async () => {
    const answered = deckCard();
    const userId = newId();
    // A resposta ficou de antes, sem rede.
    window.localStorage.setItem(`${REVIEW_QUEUE_KEY_PREFIX}${userId}`, JSON.stringify([pendingAnswer(answered)]));
    vi.mocked(recordReview).mockRejectedValue(new Error('rede fora'));
    const read = deferred<ReturnType<typeof reviewDeck>>();
    vi.mocked(getReviewDeck)
      .mockReset()
      .mockImplementationOnce(() => read.promise)
      .mockImplementation(() => new Promise(() => undefined));
    const rendered = renderCards(userId);
    await waitFor(() => expect(getReviewDeck).toHaveBeenCalled());
    vi.mocked(recordReview).mockResolvedValue({ status: 'recorded' });
    await getReviewQueue()?.flush();
    expect(getReviewQueue()?.items()).toEqual([]);
    // O servidor leu antes de gravar: o baralho ainda traz o card.
    read.resolve(reviewDeck([answered, deckCard()]));
    await rendered;
    expect(await screen.findByRole('link', { name: 'Revisar 1 card' })).toBeDefined();
  });

  it('armazenamento cheio: avisa enquanto a resposta só está na memória e some quando ela é enviada', async () => {
    const answered = deckCard();
    const userId = newId();
    serve(reviewDeck([answered, deckCard()]));
    full = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    await renderCards(userId);
    const answer = pendingAnswer(answered);
    getReviewQueue()?.put(answer);
    const warning = 'O armazenamento do navegador está cheio. Não feche esta aba até as respostas serem enviadas.';
    // Antes dos 2 s seguidos, nada: quem envia logo não vê aviso.
    expect(screen.queryByText(warning)).toBeNull();
    expect(await screen.findByText(warning, {}, { timeout: 4000 })).toBeDefined();

    vi.mocked(recordReview).mockResolvedValue({ status: 'recorded' });
    await getReviewQueue()?.flush();
    await waitFor(() => expect(screen.queryByText(warning)).toBeNull());
    expect(getReviewQueue()?.items()).toEqual([]);
    expect(vi.mocked(recordReview).mock.calls.at(-1)?.[0]).toMatchObject({ data: { id: answer.id } });
  });

  it('sem rede e com o armazenamento cheio, um aviso só: o de armazenamento', async () => {
    const answered = deckCard();
    const userId = newId();
    serve(reviewDeck([answered, deckCard()]));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    full = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    await renderCards(userId);
    getReviewQueue()?.put(pendingAnswer(answered));
    expect(await screen.findByRole('link', { name: 'Revisar 1 card' })).toBeDefined();
    // O da rede não chega a aparecer: sumiria 2 s depois, movendo o que vem abaixo.
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
    expect(await screen.findByText(/O armazenamento do navegador está cheio/, {}, { timeout: 4000 })).toBeDefined();
    expect(screen.queryByText(/Sem conexão/)).toBeNull();
  });
});
