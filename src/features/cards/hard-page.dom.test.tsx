import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HardList, HardRow } from '@/domain/hard-sentences';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle, variantId } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { getReviewQueue, REVIEW_QUEUE_KEY_PREFIX } from '@/shared/review/review-queue';
import { getHardSentences, recordReview } from './cards.server';
import { deckCard, deferred, pendingAnswer, renderRoute } from './cards-test-utils';
import { hardList, hardRow, hardRows, hardText } from './hard-test-utils';

vi.mock('./cards.server', () => ({ getHardSentences: vi.fn(), getHardCount: vi.fn(), recordReview: vi.fn() }));

const serve = (list: HardList) => vi.mocked(getHardSentences).mockResolvedValue(list);
const open = (search = '', userId?: string) => renderRoute('/cards/dificeis', userId, search);
const rows = () => screen.queryAllByRole('listitem');
const sentences = () => rows().map((row) => row.querySelector('p')?.textContent);
const row = (index: number) => {
  const found = rows()[index];
  if (!found) throw new Error(`sem a linha ${index}`);
  return within(found);
};
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const searchOf = (router: { state: { location: { search: unknown } } }) => router.state.location.search;
const trainLink = (name: string) => screen.getByRole('link', { name }) as HTMLAnchorElement;
const searchParams = (link: HTMLAnchorElement) => Object.fromEntries(new URL(link.href).searchParams);

// Um texto de iniciante e um de viagem; os de viagem vêm no fim, depois do corte de 20.
const twoTexts = () =>
  hardList(
    [
      ...hardRows(20),
      ...hardRows(5, { textId: 'text-2', textNumber: 2 }).map((r) => ({
        ...r,
        original: `Trip ${r.sentencePosition}.`,
      })),
    ],
    { texts: [hardText(1, ['iniciante']), hardText(2, ['viagem']), hardText(3, ['vazia'])] },
  );

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(recordReview).mockReset().mockRejectedValue(new Error('rede fora'));
  vi.mocked(getHardSentences).mockReset();
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.restoreAllMocks();
});

describe('4.4 C-04: a lista das frases difíceis', () => {
  it('mostra na ordem do servidor, com texto, número da frase e erros por tipo, sem violação de axe', async () => {
    const kinds: HardRow['kinds'] = [
      { kind: 'reading', cardId: newId(), errors: 1, cleared: false },
      { kind: 'listening', cardId: newId(), errors: 3, cleared: true },
    ];
    serve(
      hardList([
        hardRow(11, { textNumber: 14, textTitle: 'Blue Lake Inn', kinds }),
        hardRow(4, { original: 'Segunda.', language: 'es' }),
      ]),
    );
    const { container } = await open();
    await screen.findByRole('heading', { name: 'Frases difíceis' });
    expect(sentences()).toEqual(['Sentence number 11.', 'Segunda.']);
    expect(row(0).getByText('Sentence number 11.').getAttribute('lang')).toBe('en');
    expect(row(1).getByText('Segunda.').getAttribute('lang')).toBe('es');
    expect(row(0).getByText('#014 · Blue Lake Inn · frase 12')).toBeDefined();
    expect(rows()[0]?.textContent).toContain('Dias com erro: Escuta 3 · Leitura 1');
    expect(row(1).getByText('#001 · Oliver Grant · frase 05')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Cards' })).toHaveProperty('pathname', '/cards');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('a tradução fica escondida até o toque e leva o foco', async () => {
    serve(hardList([hardRow(0), hardRow(1)]));
    await open();
    await screen.findByText('Sentence number 1.');
    expect(screen.queryByText('Frase número 1.')).toBeNull();
    await userEvent.click(row(1).getByRole('button', { name: 'Ver tradução' }));
    expect(document.activeElement?.textContent).toBe('Frase número 1.');
    expect(document.activeElement?.getAttribute('lang')).toBe('pt-BR');
    expect(screen.queryByText('Frase número 0.')).toBeNull();
    expect(row(1).queryByRole('button', { name: 'Ver tradução' })).toBeNull();
  });

  it('mostra 20 de cada vez; o último "Mostrar mais" passa o foco para a primeira frase nova', async () => {
    serve(hardList(hardRows(45)));
    await open();
    await screen.findByText('Sentence number 0.');
    expect(rows()).toHaveLength(20);
    await click('Mostrar mais');
    expect(rows()).toHaveLength(40);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mostrar mais' }));
    await click('Mostrar mais');
    expect(rows()).toHaveLength(45);
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull();
    expect(document.activeElement).toBe(rows()[40]);
  });

  it('o filtro vale sobre todas, não só sobre as 20 à vista, e trocar de filtro volta a 20', async () => {
    serve(twoTexts());
    const { router } = await open();
    await screen.findByText('Sentence number 0.');
    await click('Mostrar mais');
    expect(rows()).toHaveLength(25);
    await click('#viagem');
    await waitFor(() => expect(searchOf(router)).toEqual({ tag: 'viagem' }));
    expect(sentences()).toEqual(['Trip 0.', 'Trip 1.', 'Trip 2.', 'Trip 3.', 'Trip 4.']);
    await click('Todos');
    await waitFor(() => expect(rows()).toHaveLength(20));
    expect(searchOf(router)).toEqual({});
  });

  it('o filtro vem da URL, por tag ou por textos; o que não existe é ignorado e sai dela', async () => {
    serve(twoTexts());
    const first = await open('?textos=2');
    await screen.findByText('Trip 0.');
    expect(rows()).toHaveLength(5);
    first.unmount();
    cleanup();
    const { router } = await open('?tag=inexistente');
    await screen.findByText('Sentence number 0.');
    expect(rows()).toHaveLength(20);
    await waitFor(() => expect(searchOf(router)).toEqual({}));
  });

  it('sem frase no filtro diz qual, e "Ver todas" volta', async () => {
    serve(twoTexts());
    const { router } = await open('?tag=vazia');
    expect(await screen.findByText('Nenhuma frase difícil em #vazia.')).toBeDefined();
    expect(screen.getByRole('group', { name: 'Escopo' })).toBeDefined();
    await click('Ver todas');
    await waitFor(() => expect(searchOf(router)).toEqual({}));
    expect(rows()).toHaveLength(20);
  });

  it.each([
    [false, 'Ainda não há respostas suficientes.'],
    [true, 'Nenhuma frase difícil agora.'],
  ])('sem nenhuma difícil (respostas bastantes: %s) não há filtro nem treino', async (enough, message) => {
    serve(hardList([], { enough, texts: [hardText(1, ['viagem'])] }));
    const { container } = await open('?tag=viagem');
    expect(await screen.findByText(message)).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Escopo' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Treinar/ })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem tradução ou sem áudio a frase diz o que falta e não conta no treino', async () => {
    serve(
      hardList([
        hardRow(0, { translation: '  ' }),
        hardRow(1, { hasAudio: false, startMs: null, endMs: null }),
        hardRow(2),
      ]),
    );
    const { container } = await open();
    await screen.findByText('Sentence number 2.');
    expect(row(0).getByText('Falta a tradução; fica fora do treino')).toBeDefined();
    expect(row(0).queryByRole('button', { name: 'Ver tradução' })).toBeNull();
    expect(row(0).getByRole('button', { name: 'Ouvir' })).toBeDefined();
    expect(row(1).getByText('Falta marcar o áudio; fica fora do treino')).toBeDefined();
    expect(row(1).queryByRole('button', { name: 'Ouvir' })).toBeNull();
    expect(row(2).queryByText(/fica fora do treino/)).toBeNull();
    expect(trainLink('Treinar 1 frase')).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('o botão leva ao estudo livre com o filtro e conta no máximo 20', async () => {
    serve(twoTexts());
    const first = await open();
    await screen.findByText('Sentence number 0.');
    expect(searchParams(trainLink('Treinar 20 frases'))).toEqual({ dificeis: '1' });
    expect(trainLink('Treinar 20 frases').pathname).toBe('/cards/estudo-livre');
    first.unmount();
    cleanup();
    await open('?tag=viagem');
    await screen.findByText('Trip 0.');
    expect(searchParams(trainLink('Treinar 5 frases'))).toEqual({ dificeis: '1', tag: 'viagem' });
  });

  it('sem nenhuma que dê para treinar não há botão', async () => {
    serve(hardList([hardRow(0, { translation: '' })]));
    await open();
    expect(await screen.findByText('Nada para treinar: falta tradução ou áudio marcado.')).toBeDefined();
    expect(screen.queryByRole('link', { name: /Treinar/ })).toBeNull();
  });

  it('envia o que o aparelho respondeu antes de ler, e relê quando uma resposta é entregue', async () => {
    const userId = newId();
    window.localStorage.setItem(`${REVIEW_QUEUE_KEY_PREFIX}${userId}`, JSON.stringify([pendingAnswer(deckCard())]));
    serve(hardList([hardRow(0)]));
    const delivery = deferred<void>();
    vi.mocked(recordReview).mockImplementation(() => delivery.promise.then(() => Promise.reject(new Error('rede'))));
    const opening = open('', userId);
    await waitFor(() => expect(recordReview).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    // Com o envio ainda no ar, a lista não foi pedida.
    expect(getHardSentences).not.toHaveBeenCalled();
    delivery.resolve();
    await opening;
    await screen.findByText('Sentence number 0.');
    serve(hardList([hardRow(7)]));
    vi.mocked(recordReview).mockResolvedValue({ status: 'ok' } as never);
    await act(async () => {
      await getReviewQueue()?.flush();
    });
    expect(await screen.findByText('Sentence number 7.')).toBeDefined();
  });
});

describe('4.4 C-05: ouvir', () => {
  const AUDIO = variantId(1);
  // O áudio chega, o cabeçalho é lido e o som começa.
  const start = (test: ReturnType<typeof createRig>) =>
    act(async () => {
      await settle();
      test.element.loaded();
      test.element.startPlayback();
    });
  const rig = () => {
    const test = createRig([audio(AUDIO)]);
    configurePlayer(test.fetchPlayable, { ...test.deps });
    return test;
  };

  it('toca só o trecho da frase pedida, uma linha por vez, e "Parar" para', async () => {
    const test = rig();
    serve(hardList(hardRows(3, { variantId: AUDIO })));
    await open();
    await screen.findByText('Sentence number 2.');
    await userEvent.click(row(2).getByRole('button', { name: 'Ouvir' }));
    await start(test);
    expect(test.element.currentTime).toBe(2);
    expect(row(2).getByRole('button', { name: 'Parar a frase' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Parar a frase' })).toHaveLength(1);
    await userEvent.click(row(1).getByRole('button', { name: 'Ouvir' }));
    await start(test);
    expect(test.element.currentTime).toBe(1);
    expect(row(1).getByRole('button', { name: 'Parar a frase' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Parar a frase' })).toHaveLength(1);
    await userEvent.click(row(1).getByRole('button', { name: 'Parar a frase' }));
    expect(test.element.paused).toBe(true);
    expect(screen.queryByRole('button', { name: 'Parar a frase' })).toBeNull();
  });

  it('entrar na tela não pausa o que está tocando', async () => {
    const test = rig();
    serve(hardList([hardRow(0, { variantId: AUDIO })]));
    const player = getPlayer();
    player?.signIn(newId());
    player?.prepare(AUDIO);
    await settle();
    player?.play([AUDIO]);
    await start(test);
    expect(test.element.paused).toBe(false);
    const pauses = test.element.pauseCalls;
    await open();
    await screen.findByText('Sentence number 0.');
    expect(test.element.pauseCalls).toBe(pauses);
    expect(test.element.paused).toBe(false);
  });

  it('a falha ao tocar fica na linha pedida e "Tentar de novo" devolve o foco ao "Ouvir" dela', async () => {
    const test = rig();
    serve(hardList(hardRows(2, { variantId: AUDIO })));
    await open();
    await screen.findByText('Sentence number 1.');
    test.failNextFetch();
    await userEvent.click(row(1).getByRole('button', { name: 'Ouvir' }));
    expect(await screen.findByText('Não foi possível tocar esta frase.')).toBeDefined();
    expect(row(0).queryByText('Não foi possível tocar esta frase.')).toBeNull();
    await userEvent.click(row(1).getByRole('button', { name: 'Tentar de novo' }));
    expect(document.activeElement).toBe(row(1).getByRole('button', { name: /Ouvir|Parar a frase/ }));
  });
});

describe('4.4 C-08: falha', () => {
  it('mostra o aviso com "Tentar de novo", que carrega a lista', async () => {
    vi.mocked(getHardSentences).mockRejectedValue(new Error('rede fora'));
    const { container } = await open();
    expect(await screen.findByText('Não foi possível carregar as frases difíceis.')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Frases difíceis' })).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
    serve(hardList([hardRow(3)]));
    await click('Tentar de novo');
    expect(await screen.findByText('Sentence number 3.')).toBeDefined();
  });
});
