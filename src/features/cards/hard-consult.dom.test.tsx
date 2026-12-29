import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle, variantId } from '@/shared/audio/player-test-kit';
import { rememberRemovedSentence } from '@/shared/cards/removed-sentences';
import { axeViolations } from '@/shared/lib/test/axe';
import { getHardSentences } from './cards.server';
import { deferred, renderRoute } from './cards-test-utils';
import { hardList, hardRows, hardText } from './hard-test-utils';
import { dropHeldList } from './held-list';

vi.mock('./cards.server', () => ({ getHardSentences: vi.fn(), getHardCount: vi.fn(), recordReview: vi.fn() }));
const chunk = vi.hoisted(() => ({ loadUnravel: vi.fn(async () => true) }));
vi.mock('./unravel-chunk', () => chunk);

const AUDIO = variantId(1);
// 45 frases de viagem e uma de fora, para o filtro, a quantidade e uma frase que não é a primeira.
const trip = hardRows(45, { variantId: AUDIO });
const outside = hardRows(1, { textId: 'text-2', textNumber: 2, variantId: AUDIO, original: 'Outside.' });
const list = () => hardList([...trip, ...outside], { texts: [hardText(1, ['viagem']), hardText(2, ['casa'])] });
const target = trip[30] as (typeof trip)[number];

const rows = () => screen.queryAllByRole('listitem');
const openButton = (position: number) =>
  within(screen.getByText(`Sentence number ${position}.`).closest('li') as HTMLElement).getByRole('button', {
    name: 'Abrir no texto',
  });
const inText = () => screen.findByText('/textos/$textId/desvendar');
const goBack = (router: { history: { back: () => void } }) => act(async () => router.history.back());

beforeEach(() => {
  window.localStorage.clear();
  chunk.loadUnravel.mockReset().mockResolvedValue(true);
  vi.mocked(getHardSentences).mockReset().mockResolvedValue(list());
});
afterEach(() => {
  cleanup();
  dropHeldList();
  resetPlayer();
  window.scrollTo(0, 0);
});

// Filtro, 40 à vista, uma tradução revelada e a 31ª aberta no texto.
async function openFromList(render: Awaited<ReturnType<typeof renderRoute>>) {
  await screen.findByText('Sentence number 0.');
  await userEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }));
  await userEvent.click(
    within(screen.getByText('Sentence number 30.').closest('li') as HTMLElement).getByRole('button', {
      name: 'Ver tradução',
    }),
  );
  await userEvent.click(openButton(30));
  await inText();
  return render;
}
const open = async (search = '?tag=viagem') => openFromList(await renderRoute('/cards/dificeis', undefined, search));

describe('4.4 C-06: abrir a frase no texto e voltar', () => {
  it('leva a frase e a variante, e a volta traz filtro, quantidade, reveladas e foco sem reler', async () => {
    const { router } = await open();
    expect(router.state.location.pathname).toBe(`/textos/${target.textId}/desvendar`);
    expect(router.state.location.search).toEqual({ variante: AUDIO });
    expect(router.state.location.state).toMatchObject({
      cardsOrigin: { kind: 'hard', sentenceId: target.sentenceId },
    });
    vi.mocked(getHardSentences).mockClear().mockRejectedValue(new Error('rede fora'));
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    expect(router.state.location.search).toEqual({ tag: 'viagem' });
    expect(rows()).toHaveLength(40);
    expect(screen.getByText('Frase número 30.')).toBeDefined();
    expect(screen.queryByText('Frase número 29.')).toBeNull();
    expect(document.activeElement).toBe(openButton(30));
    expect(getHardSentences).not.toHaveBeenCalled();
  });

  it('avançar e voltar de novo pelo navegador também restaura', async () => {
    const { router } = await open();
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    await act(async () => router.history.forward());
    await inText();
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    expect(rows()).toHaveLength(40);
    expect(document.activeElement).toBe(openButton(30));
  });

  it('a frase tirada dos cards na consulta não volta, e o foco vai para o título', async () => {
    const { router } = await open();
    rememberRemovedSentence(target.sentenceId);
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    expect(screen.queryByText('Sentence number 30.')).toBeNull();
    expect(rows()).toHaveLength(40);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Frases difíceis' }));
  });

  it('entrar de novo, sem ser voltando, lê a lista outra vez, nas primeiras 20', async () => {
    const { router } = await open();
    vi.mocked(getHardSentences).mockClear();
    await act(() => router.navigate({ to: '/cards/dificeis', search: { tag: 'viagem' } }));
    await screen.findByText('Sentence number 0.');
    expect(getHardSentences).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(20);
    expect(screen.queryByText('Frase número 30.')).toBeNull();
  });

  it.each([0, 200])('o segundo toque depois de %i ms não empilha outra entrada', async (gap) => {
    const trip = deferred();
    const { router } = await renderRoute('/cards/dificeis', undefined, '', () => trip.promise);
    await screen.findByText('Sentence number 0.');
    const button = openButton(2);
    fireEvent.click(button);
    if (gap > 0) await act(() => new Promise((resolve) => setTimeout(resolve, gap)));
    fireEvent.click(button);
    await act(async () => trip.resolve());
    await inText();
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    expect(router.history.location.pathname).toBe('/cards/dificeis');
    expect(document.activeElement).toBe(openButton(2));
  });

  it.each([
    ['trocar o filtro', () => fireEvent.click(screen.getByRole('button', { name: '#casa' })), '/cards/dificeis'],
    ['voltar a Cards', () => fireEvent.click(screen.getByRole('link', { name: 'Cards' })), '/cards'],
  ])('com o Desvendar ainda baixando, %s não deixa o toque levar para lá depois', async (_name, leave, stays) => {
    const download = deferred<boolean>();
    const { router } = await renderRoute('/cards/dificeis');
    await screen.findByText('Sentence number 0.');
    chunk.loadUnravel.mockReturnValueOnce(download.promise);
    fireEvent.click(openButton(2));
    await act(async () => void leave());
    await act(async () => download.resolve(true));
    expect(router.history.location.pathname).toBe(stays);
  });

  it('sem o código do texto avisa no lugar, e voltar mostra a mesma lista na mesma rolagem', async () => {
    const { router, container } = await renderRoute('/cards/dificeis');
    await screen.findByText('Sentence number 0.');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar mais' }));
    window.scrollTo(0, 640);
    chunk.loadUnravel.mockResolvedValue(false);
    await userEvent.click(openButton(30));
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Frases difíceis' })).toBeNull();
    expect(router.history.location.pathname).toBe('/cards/dificeis');
    expect(await axeViolations(container)).toEqual([]);
    window.scrollTo(0, 0);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar às frases difíceis' }));
    expect(screen.queryByText('Não foi possível carregar o texto')).toBeNull();
    expect(rows()).toHaveLength(40);
    expect(window.scrollY).toBe(640);
    expect(document.activeElement).toBe(openButton(30));
    expect(getHardSentences).toHaveBeenCalledTimes(1);
  });

  it('"Tentar de novo" leva ao texto, e a lista guardada é a da rolagem de antes da falha', async () => {
    const { router } = await renderRoute('/cards/dificeis');
    await screen.findByText('Sentence number 0.');
    window.scrollTo(0, 640);
    chunk.loadUnravel.mockResolvedValueOnce(false);
    await userEvent.click(openButton(2));
    await screen.findByText('Não foi possível carregar o texto');
    window.scrollTo(0, 0);
    const before = vi.spyOn(window, 'scrollTo');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await inText();
    expect(before).toHaveBeenCalledWith(0, 640);
    before.mockRestore();
    await goBack(router);
    await screen.findByText('Sentence number 0.');
    expect(document.activeElement).toBe(openButton(2));
  });

  it('a falha para o trecho que tocava', async () => {
    const rig = createRig([audio(AUDIO)]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await renderRoute('/cards/dificeis');
    await screen.findByText('Sentence number 0.');
    const row = within(screen.getByText('Sentence number 2.').closest('li') as HTMLElement);
    await userEvent.click(row.getByRole('button', { name: 'Ouvir' }));
    await act(async () => {
      await settle();
      rig.element.loaded();
      rig.element.startPlayback();
    });
    expect(rig.element.paused).toBe(false);
    chunk.loadUnravel.mockResolvedValueOnce(false);
    await userEvent.click(openButton(2));
    await waitFor(() => expect(rig.element.paused).toBe(true));
  });
});
