import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckCard, DeckText, ReviewDeck } from '@/domain/review-queue';
import { axeViolations } from '@/shared/lib/test/axe';
import { getReviewDeck } from './cards.server';
import { deckCard, renderCards, renderRoute, reviewDeck } from './cards-test-utils';

vi.mock('./cards.server', () => ({ getReviewDeck: vi.fn(), recordReview: vi.fn() }));

// Um texto com `count` cards novos, cada um numa frase.
function textWith(number: number, count: number, tags: string[] = []) {
  const textId = `text-${number}`;
  const text: DeckText = { textId, number, title: `Texto ${number}`, phase: 'practicing', tags, free: count };
  const cards: DeckCard[] = Array.from({ length: count }, () => deckCard({ textId, textNumber: number }));
  return { text, cards };
}
function deckOf(parts: ReturnType<typeof textWith>[], overrides: Partial<ReviewDeck> = {}) {
  return reviewDeck(
    parts.flatMap((part) => part.cards),
    { texts: parts.map((part) => part.text), ...overrides },
  );
}
const serve = (deck: ReviewDeck) => vi.mocked(getReviewDeck).mockResolvedValue(deck);
const limits = (newPerDay: number, reviewsPerDay = 200) => ({ newPerDay, reviewsPerDay, newOrder: 'mixed' as const });
const scopeChips = () =>
  within(screen.getByRole('group', { name: 'Escopo' }))
    .getAllByRole('button')
    .map((button) => button.textContent);
const button = (name: string) => screen.getByRole('button', { name });
const review = (count: string) => screen.findByRole('link', { name: `Revisar ${count}` });
const searchOf = (router: { state: { location: { search: unknown } } }) => router.state.location.search;

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tagged = () => [
  textWith(1, 3, ['viagem', 'aula']),
  textWith(2, 2, ['trabalho', 'b']),
  textWith(3, 1, ['música', 'c#']),
];

describe('2.1c C-01: chips do escopo', () => {
  it('Todos, cinco tags da que tem mais para a que tem menos (empate por nome), "Mais tags" e textos', async () => {
    serve(deckOf(tagged()));
    const { container } = await renderCards();
    await review('6 cards');
    expect(scopeChips()).toEqual([
      'Todos',
      '#aula',
      '#viagem',
      '#b',
      '#trabalho',
      '#c#',
      'Mais tags',
      'Escolher textos',
    ]);
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    serve(deckOf(tagged().slice(0, 2)));
    await renderCards();
    await review('5 cards');
    expect(scopeChips()).toEqual(['Todos', '#aula', '#viagem', '#b', '#trabalho', 'Escolher textos']);
  });

  it('o chip filtra contagem, URL e sessão; a tag de "Mais tags" toma o lugar do botão e ainda abre a lista', async () => {
    const user = userEvent.setup();
    serve(deckOf(tagged()));
    const { router, container } = await renderCards();
    await user.click(await screen.findByRole('button', { name: '#viagem' }));
    expect(await review('3 cards')).toHaveProperty('search', '?tag=viagem');
    expect(searchOf(router)).toEqual({ tag: 'viagem' });
    await user.click(button('Mais tags'));
    const dialog = await screen.findByRole('dialog', { name: 'Escolher tag' });
    expect(await axeViolations(container.ownerDocument.body)).toEqual([]);
    await user.click(within(dialog).getByRole('radio', { name: '#música 1' }));
    await user.click(within(dialog).getByRole('button', { name: 'Usar #música' }));
    await review('1 card');
    expect(scopeChips()).toContain('#música');
    expect(scopeChips()).not.toContain('Mais tags');
    await waitFor(() => expect(document.activeElement).toBe(button('#música')));
    await user.click(button('#música'));
    expect(await screen.findByRole('dialog', { name: 'Escolher tag' })).toBeTruthy();
  });

  it('"Escolher textos" mostra o número de cada um; o chip diz "1 texto" e "2 textos"; o foco volta', async () => {
    const user = userEvent.setup();
    serve(deckOf(tagged()));
    const { router } = await renderCards();
    await user.click(await screen.findByRole('button', { name: 'Escolher textos' }));
    let dialog = await screen.findByRole('dialog', { name: 'Escolher textos' });
    expect(within(dialog).getByRole('button', { name: 'Escolha um texto' })).toHaveProperty('disabled', true);
    await user.click(within(dialog).getByRole('checkbox', { name: '002 · Texto 2 2' }));
    await user.click(within(dialog).getByRole('button', { name: 'Usar 1 texto' }));
    await review('2 cards');
    await waitFor(() => expect(document.activeElement).toBe(button('1 texto')));
    await user.click(button('1 texto'));
    dialog = await screen.findByRole('dialog', { name: 'Escolher textos' });
    await user.click(within(dialog).getByRole('checkbox', { name: '001 · Texto 1 3' }));
    await user.click(within(dialog).getByRole('button', { name: 'Usar 2 textos' }));
    await review('5 cards');
    expect(button('2 textos').getAttribute('aria-pressed')).toBe('true');
    expect(searchOf(router)).toEqual({ textos: '1,2' });
  });

  it('C-02: tag ou texto que sumiu sai da URL; com a leitura falhando depois, o escopo fica', async () => {
    serve(deckOf(tagged()));
    const gone = await renderRoute('/cards', undefined, '?tag=sumiu');
    await review('6 cards');
    await waitFor(() => expect(searchOf(gone.router)).toEqual({}));
    cleanup();
    const partial = await renderRoute('/cards', undefined, '?textos=2,9');
    await review('2 cards');
    await waitFor(() => expect(searchOf(partial.router)).toEqual({ textos: 2 }));
    // A releitura falha e o baralho na tela é o antigo: nada é reescrito.
    vi.mocked(getReviewDeck).mockRejectedValue(new Error('rede'));
    await act(() => partial.queryClient.invalidateQueries());
    expect(searchOf(partial.router)).toEqual({ textos: 2 });
  });
});

describe('2.1c: o que o limite deixa para amanhã', () => {
  const due = (textId: string) => deckCard({ textId, reps: 2 });
  it.each([
    [2, 0, limits(1), '1 novo fica para amanhã'],
    [4, 0, limits(1), '3 novos ficam para amanhã'],
    [0, 26, limits(20, 25), '1 revisão fica para amanhã'],
    [0, 27, limits(20, 25), '2 revisões ficam para amanhã'],
    [3, 27, limits(1, 25), '2 novos e 2 revisões ficam para amanhã'],
  ])('%i novos e %i revisões', async (fresh, reviews, chosen, line) => {
    serve(
      reviewDeck([...textWith(1, fresh).cards, ...Array.from({ length: reviews }, () => due('text-1'))], {
        limits: chosen,
      }),
    );
    await renderCards();
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it('D21: com o limite de novos em 0, eles não aparecem nem seguram o "Limite de hoje"', async () => {
    serve(deckOf([textWith(1, 3)], { limits: limits(0) }));
    await renderCards();
    expect(await screen.findByText('Nada para revisar agora.')).toBeTruthy();
    expect(screen.queryByText(/amanhã|Limite/)).toBeNull();
  });

  it('limite alcançado sem nada em Todos: "Abrir Ajustes", sem chips', async () => {
    const [first] = textWith(1, 1).cards;
    const facts = [{ id: 'f', cardId: 'outro', sentenceId: 'outra', round: 0, reviewedAt: '2026-12-23T12:00:00.000Z' }];
    serve(reviewDeck(first ? [first] : [], { limits: limits(1), facts, totalCards: 3 }));
    const { container } = await renderCards();
    expect(await screen.findByText('Limite de hoje alcançado.')).toBeTruthy();
    expect(screen.getByText('1 card fica para amanhã. Você pode mudar o limite em Ajustes.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir Ajustes' })).toHaveProperty('pathname', '/ajustes');
    expect(screen.queryByRole('group', { name: 'Escopo' })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('nada no escopo: diz qual e leva a Todos, sem a próxima revisão do dia inteiro', async () => {
    const user = userEvent.setup();
    const later = { ...textWith(2, 0, ['viagem']) };
    later.cards = [deckCard({ textId: 'text-2', reps: 2, dueAt: '2027-01-05T12:00:00.000Z' })];
    serve(deckOf([textWith(1, 2), later], { next: { inDays: 3, count: 1 } }));
    const { router } = await renderRoute('/cards', undefined, '?tag=viagem');
    expect(await screen.findByText('Nada para revisar em #viagem.')).toBeTruthy();
    expect(screen.queryByText(/Próxima revisão/)).toBeNull();
    await user.click(button('Ver todos os 2 cards'));
    await review('2 cards');
    expect(searchOf(router)).toEqual({});
    cleanup();
    await renderRoute('/cards', undefined, '?textos=2');
    expect(await screen.findByText('Nada para revisar neste texto.')).toBeTruthy();
    cleanup();
    // Todos também vazio: a tela fala do dia, com a próxima, e os chips seguem.
    serve(deckOf([later], { next: { inDays: 3, count: 1 } }));
    await renderRoute('/cards', undefined, '?tag=viagem');
    expect(await screen.findByText('Nada para revisar agora.')).toBeTruthy();
    expect(screen.getByText('Próxima revisão: em 3 dias, 1 card.')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Escopo' })).toBeTruthy();
  });
});

describe('2.1c C-01: a sessão é a do escopo', () => {
  it('revisa o que a contagem prometeu, não muda com o baralho novo e sai para o mesmo escopo', async () => {
    serve(deckOf(tagged()));
    const { router, queryClient } = await renderRoute('/cards/revisar', undefined, '?tag=trabalho');
    expect(await screen.findByRole('heading', { name: /card 1 de 2/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sair da sessão' })).toHaveProperty('search', '?tag=trabalho');
    serve(deckOf([textWith(1, 4, ['trabalho'])], { limits: limits(0) }));
    await act(() => queryClient.invalidateQueries());
    expect(screen.getByRole('heading', { name: /card 1 de 2/ })).toBeTruthy();
    expect(searchOf(router)).toEqual({ tag: 'trabalho' });
  });
});

describe('2.1c C-02: leitura que falha', () => {
  it('não reescreve a URL com o baralho velho', async () => {
    serve(deckOf(tagged()));
    const { router, queryClient } = await renderCards();
    await review('6 cards');
    vi.mocked(getReviewDeck).mockRejectedValue(new Error('rede fora'));
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByText('Não foi possível carregar os cards.')).toBeDefined();
    // A tag pode existir no servidor (criada noutra aba): sem leitura boa, não se sabe.
    await act(() => router.navigate({ to: '/cards', search: { tag: 'nova' } } as never));
    expect(searchOf(router)).toEqual({ tag: 'nova' });
  });
});
