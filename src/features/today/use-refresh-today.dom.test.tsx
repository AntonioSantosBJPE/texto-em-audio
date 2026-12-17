import { focusManager } from '@tanstack/react-query';
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';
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
