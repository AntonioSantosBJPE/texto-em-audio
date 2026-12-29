import { focusManager } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';
import { getReviewQueue, type QueuedReview } from '@/shared/review/review-queue';
import { configureReviewSend } from '@/shared/review/review-send';
import { renderToday, todayData } from './today-test-utils';

const server = vi.hoisted(() => ({ getToday: vi.fn() }));
vi.mock('./today.server', () => server);

const ME = newId();
const session: QueuedStudySession = {
  id: newId(),
  textId: newId(),
  variantId: newId(),
  mode: 'playlist',
  startedAt: new Date(Date.now() - 30_000).toISOString(),
  endedAt: new Date().toISOString(),
  activeSeconds: 30,
};
const listen: QueuedListen = {
  id: newId(),
  textId: newId(),
  variantId: newId(),
  source: 'study',
  listenedAt: new Date().toISOString(),
};

function queues(sendSession: () => Promise<{ status: 'recorded' }>) {
  configureStudyQueue(sendSession);
  configureListenQueue(async () => ({ status: 'recorded' }));
  const study = getStudyQueue();
  const listens = getListenQueue();
  if (!study || !listens) throw new Error('filas ausentes');
  study.signIn(ME);
  listens.signIn(ME);
  return { study, listens };
}

beforeEach(() => {
  window.localStorage.clear();
  server.getToday.mockResolvedValue(todayData({ minutes: 14 }));
});
afterEach(() => {
  cleanup();
  resetStudyQueue();
  resetListenQueue();
  vi.resetAllMocks();
});

describe('C-06: a Hoje relê quando o servidor tem coisa nova', () => {
  it('entrega de sessão de estudo relê e o número muda para o do servidor', async () => {
    const { study } = queues(async () => ({ status: 'recorded' }));
    await renderToday();
    expect(screen.getByText('faltam 6 min')).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(1);

    server.getToday.mockResolvedValue(todayData({ minutes: 15 }));
    study.put(session);
    // Entrar na fila não relê: só a confirmação do servidor.
    expect(server.getToday).toHaveBeenCalledTimes(1);
    await act(() => study.flush());
    expect(await screen.findByText('faltam 5 min')).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });

  it('entrega de escuta também relê', async () => {
    const { listens } = queues(async () => ({ status: 'recorded' }));
    await renderToday();
    server.getToday.mockResolvedValue(todayData({ minutes: 14, focus: null, hasTexts: false }));
    listens.put(listen);
    await act(() => listens.flush());
    expect(await screen.findByText('Cadastre seu primeiro texto')).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });

  it('envio que falha não relê, e nada soma no aparelho', async () => {
    const { study } = queues(async () => {
      throw new Error('rede fora');
    });
    await renderToday();
    study.put(session);
    await act(() => study.flush());
    expect(server.getToday).toHaveBeenCalledTimes(1);
    expect(screen.getByText('faltam 6 min')).toBeTruthy();
  });

  it('voltar o foco relê mesmo dentro dos 30 s de validade; sem voltar o foco não relê', async () => {
    queues(async () => ({ status: 'recorded' }));
    await renderToday();
    expect(server.getToday).toHaveBeenCalledTimes(1);

    server.getToday.mockResolvedValue(todayData({ minutes: 16 }));
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByText('faltam 4 min')).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });

  it('a Hoje desmontada para de ouvir as entregas', async () => {
    const { study } = queues(async () => ({ status: 'recorded' }));
    const view = await renderToday();
    view.unmount();
    study.put(session);
    await act(() => study.flush());
    expect(server.getToday).toHaveBeenCalledTimes(1);
  });
});

describe('4.1 D10: a Hoje relê quando as respostas de card chegam ao servidor', () => {
  const answer = (): QueuedReview => ({
    id: newId(),
    cardId: newId(),
    sentenceId: newId(),
    textId: newId(),
    kind: 'reading',
    rating: 3,
    round: 0,
    reviewedAt: new Date().toISOString(),
    previousReviewAt: null,
    next: {
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      lastReviewAt: new Date().toISOString(),
      stability: 1,
      difficulty: 1,
      state: 2,
      learningStep: 0,
      scheduledDays: 1,
      reps: 1,
      lapses: 0,
    },
  });
  // Cada envio fica preso até o teste soltar o dele. A fila é uma só no arquivo: cada teste entra com uma conta nova.
  function reviewQueue(answers: number) {
    const sends = Array.from({ length: answers }, () => deferred<{ status: 'recorded' }>());
    let next = 0;
    const send = () => (sends[next++] as (typeof sends)[number]).promise;
    configureReviewSend(send, send);
    const queue = getReviewQueue();
    if (!queue) throw new Error('fila ausente');
    queue.signIn(newId());
    for (let at = 0; at < answers; at += 1) queue.put(answer());
    return { queue, sends };
  }
  const due = (total: number) => todayData({ cards: total === 0 ? null : { newCount: total, reviewCount: 0 } });
  const send = async (gate: { resolve: (value: { status: 'recorded' }) => void }) => {
    await act(async () => {
      gate.resolve({ status: 'recorded' });
      await new Promise((done) => setTimeout(done, 0));
    });
  };

  it('voltar antes de a resposta chegar: mostra o número antigo e se corrige sozinha, com uma releitura só', async () => {
    const { queue, sends } = reviewQueue(3);
    server.getToday.mockResolvedValue(due(3));
    await renderToday();
    expect(screen.getByText('3 novos')).toBeTruthy();
    server.getToday.mockResolvedValue(due(0));
    await send(sends[0] as (typeof sends)[number]);
    await send(sends[1] as (typeof sends)[number]);
    // Ainda há resposta a caminho: não relê uma vez por resposta.
    expect(server.getToday).toHaveBeenCalledTimes(1);
    await send(sends[2] as (typeof sends)[number]);
    await act(() => queue.flush());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Revisar cards' })).toBeNull());
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });

  it('o envio que para no meio ainda relê o que chegou', async () => {
    const { queue, sends } = reviewQueue(2);
    server.getToday.mockResolvedValue(due(2));
    await renderToday();
    server.getToday.mockResolvedValue(due(1));
    await send(sends[0] as (typeof sends)[number]);
    await act(async () => {
      sends[1]?.reject(new Error('rede fora'));
      await queue.flush();
    });
    expect(await screen.findByText('1 novo')).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });

  it('entregue enquanto a tela ainda lia: relê depois de montar', async () => {
    const { queue, sends } = reviewQueue(1);
    server.getToday.mockImplementationOnce(async () => {
      // A resposta chega com a leitura em voo, antes de a tela existir para ouvir o aviso.
      sends[0]?.resolve({ status: 'recorded' });
      await queue.flush();
      return due(1);
    });
    server.getToday.mockResolvedValue(due(0));
    await renderToday();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Revisar cards' })).toBeNull());
    expect(server.getToday).toHaveBeenCalledTimes(2);
  });
});
