import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckText } from '@/domain/review-queue';
import { axeViolations } from '@/shared/lib/test/axe';
import { getFreeReviewQueue } from '@/shared/review/free-review-queue';
import { getReviewQueue } from '@/shared/review/review-queue';
import { deckCard, deferred, renderRoute, reviewDeck } from './cards-test-utils';

const server = vi.hoisted(() => ({
  getReviewDeck: vi.fn(),
  recordReview: vi.fn(),
  getFreeDeck: vi.fn(),
  getCardStats: vi.fn(),
  recordFreeReview: vi.fn(),
}));
vi.mock('./cards.server', () => server);

const textOf = (number: number, free: number): DeckText => ({
  textId: `text-${number}`,
  number,
  title: `Texto ${number}`,
  phase: 'practicing',
  tags: [],
  free,
});
const first = deckCard({ original: 'I am a nurse.' });
const second = deckCard({ original: 'I am British.', reps: 3 });
const press = (key: string, code = key) => fireEvent.keyDown(window, { key, code });
const reveal = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mostrar resposta' }));
  await screen.findByRole('button', { name: /Acertei/ });
};
const open = (search = '?textos=1') => renderRoute('/cards/estudo-livre', undefined, search);
const queued = () => getFreeReviewQueue()?.items() ?? [];

beforeEach(() => {
  localStorage.clear();
  // Sorte igual para todos: a ordem é a do baralho.
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  server.getFreeDeck.mockResolvedValue({ status: 'ok', cards: [first, second] });
  // Sem rede: as respostas ficam na fila, onde o teste as conta.
  server.recordFreeReview.mockRejectedValue(new Error('rede'));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('2.1c C-05: cartão "Estudo livre"', () => {
  // O bloco chega à parte: antes dele há o lugar reservado, com o mesmo nome.
  const panel = async () =>
    within(
      await waitFor(() => {
        const region = screen.getByRole('region', { name: 'Estudo livre' });
        expect(region.getAttribute('aria-busy')).toBeNull();
        return region;
      }),
    );
  const serve = (texts: DeckText[]) => server.getReviewDeck.mockResolvedValue(reviewDeck([first], { texts }));

  it('soma os marcados, 5 à vista do que tem mais cards, e "Ver todos" leva o foco ao sexto', async () => {
    serve([1, 2, 3, 4, 5, 6, 7].map((n) => textOf(n, n === 4 ? 0 : n)));
    const { container } = await renderRoute('/cards');
    const study = await panel();
    const names = () => study.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent);
    expect(names()).toEqual([
      '007 · Texto 77 cards',
      '006 · Texto 66 cards',
      '005 · Texto 55 cards',
      '003 · Texto 33 cards',
      '002 · Texto 22 cards',
    ]);
    expect(study.getByRole('button', { name: 'Escolha um texto' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(study.getByRole('checkbox', { name: /Texto 7/ }));
    fireEvent.click(study.getByRole('checkbox', { name: /Texto 3/ }));
    const link = study.getByRole('link', { name: 'Estudar 10 cards' });
    expect(link.getAttribute('href')).toBe('/cards/estudo-livre?textos=3%2C7');
    fireEvent.click(study.getByRole('button', { name: 'Ver todos os 6 textos' }));
    expect(document.activeElement).toBe(study.getByRole('checkbox', { name: /Texto 1/ }));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem card pronto, diz por quê', async () => {
    serve([textOf(1, 0)]);
    await renderRoute('/cards');
    expect((await panel()).getByText('Os cards destes textos esperam tradução ou marcação.')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('2.1c: sessão de estudo livre', () => {
  it('pede os textos da URL, e o errado volta no fim; o fim conta cards, acertos e de novo', async () => {
    const { container } = await open('?textos=2,1,x');
    await screen.findByText('I am a nurse.');
    expect(server.getFreeDeck).toHaveBeenCalledWith({ data: { numbers: [1, 2] } });
    expect(screen.queryByText('NOVO')).toBeNull();
    expect(screen.getByText('embaralhado · não altera o agendamento')).toBeTruthy();
    await reveal();
    expect(screen.queryByRole('button', { name: /Bom/ })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    act(() => void press('1'));
    expect(await screen.findByText('I am British.')).toBeTruthy();
    // 3 e 4 não são teclas daqui.
    await reveal();
    act(() => void press('3'));
    expect(queued()).toHaveLength(1);
    act(() => void press('2'));
    expect(await screen.findByText('I am a nurse.')).toBeTruthy();
    act(() => void press(' ', 'Space'));
    await screen.findByRole('button', { name: /Acertei/ });
    act(() => void press('2'));
    const heading = await screen.findByRole('heading', { name: '2 cards revisados' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText('Estudo livre concluído')).toBeTruthy();
    expect(screen.getByText('67%')).toBeTruthy();
    expect(screen.getByText('errei 1')).toBeTruthy();
    expect(screen.getByText('acertei 2')).toBeTruthy();
    expect(queued().map((item) => [item.cardId, item.rating])).toEqual([
      [first.cardId, 1],
      [second.cardId, 3],
      [first.cardId, 3],
    ]);
    expect(getReviewQueue()?.items()).toEqual([]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('duplo clique e tecla repetida gravam uma vez; sem guardar, o card fica e a tela avisa', async () => {
    await open();
    await reveal();
    const queue = getFreeReviewQueue();
    if (!queue) throw new Error('sem fila');
    vi.spyOn(queue, 'put').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: /Acertei/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('I am a nurse.')).toBeTruthy();
    const right = screen.getByRole('button', { name: /Acertei/ });
    act(() => {
      right.click();
      right.click();
      press('2');
    });
    expect(queued()).toHaveLength(1);
    expect(await screen.findByText('I am British.')).toBeTruthy();
  });

  it('texto que sumiu, foi arquivado ou URL sem texto: diz que não há o que estudar', async () => {
    server.getFreeDeck.mockResolvedValue({ status: 'ok', cards: [] });
    await open('?textos=999');
    const heading = await screen.findByRole('heading', { name: 'Nada para estudar nestes textos.' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    cleanup();
    server.getFreeDeck.mockClear();
    await open('');
    await screen.findByRole('heading', { name: 'Nada para estudar nestes textos.' });
    expect(server.getFreeDeck).not.toHaveBeenCalled();
  });

  it('falha ao carregar mostra "Tentar de novo", que carrega a sessão', async () => {
    server.getFreeDeck.mockRejectedValueOnce(new Error('rede'));
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByText('I am a nurse.')).toBeTruthy());
  });
});

describe('4.5 C-07: desfazer no estudo livre', () => {
  it('o errado volta na frente, sem a cópia do fim, e o desfazer vai atrás da resposta', async () => {
    await open();
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Errei$/ }));
    await screen.findByText(/^2\/3 · /);
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer “Errei”' }));
    await screen.findByText(/^1\/2 · /);
    expect(screen.getByText('I am a nurse.')).toBeTruthy();
    const [answered, undo] = queued();
    expect(undo).toMatchObject({ undo: answered?.id, cardId: first.cardId, rating: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Acertei$/ }));
    await reveal();
    act(() => void press('2'));
    await screen.findByRole('heading', { name: '2 cards revisados' });
    expect(screen.getByText('errei 0')).toBeTruthy();
    expect(screen.getByText('acertei 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer “Acertei”' }));
    await screen.findByText(/^2\/2 · /);
    expect(screen.getByText('I am British.')).toBeTruthy();
    expect(queued()).toHaveLength(5);
  });
});

describe('4.5 C-11: abrir a frase no texto pelo estudo livre', () => {
  it('o segundo toque, já a caminho do texto, não perde a sessão nem empilha outra entrada', async () => {
    // As chaves das entradas do histórico saem de `Math.random`: com a sorte fixa seriam todas iguais.
    vi.mocked(Math.random).mockRestore();
    const trip = deferred();
    const { router } = await renderRoute('/cards/estudo-livre', undefined, '?textos=1', () => trip.promise);
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Acertei$/ }));
    await reveal();
    const link = () => screen.getByRole('button', { name: /^Abrir no texto/ });
    fireEvent.click(link());
    fireEvent.click(link());
    await act(async () => undefined);
    expect(router.history.location.pathname).toContain('/desvendar');
    fireEvent.click(link());
    await act(async () => trip.resolve());
    await screen.findByText('/textos/$textId/desvendar');
    act(() => router.history.back());
    expect(await screen.findByText(/^2\/2 · /)).toBeTruthy();
    expect(router.history.location.pathname).toBe('/cards/estudo-livre');
    expect(screen.getByRole('button', { name: /Acertei$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Desfazer “Acertei”' })).toBeTruthy();
  });
});
