import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Word } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import { wordKeys } from '@/shared/lib/word-keys';
import type { ApplyWordOpInput } from './schemas';
import { useLiveWords, useWordActions } from './use-words';
import { createWordDelivery } from './word-delivery';
import { journalMark } from './word-journal';
import { type ApplyWordOpStatus, getWordQueue, resetWordQueue } from './word-queue';

// A entrega do app importa a server function; o teste entrega com o próprio envio.
vi.mock('./words.server', () => ({ applyWordOp: vi.fn() }));

const ME = newId();

type Reply = { status: ApplyWordOpStatus };

// Servidor falso com o envio e a leitura soltos pelo teste.
function server() {
  const state = { status: 'new' as Word['status'] };
  const sends: { input: ApplyWordOpInput; answer: (status?: ApplyWordOpStatus) => void }[] = [];
  const send = (input: ApplyWordOpInput) =>
    new Promise<Reply>((resolve) => {
      sends.push({
        input,
        answer: (status = 'applied') => {
          if (status === 'applied' && input.kind === 'status') state.status = input.status;
          resolve({ status });
        },
      });
    });
  const snapshot = (): Word[] => [{ term: 'cat', status: state.status, baseTerm: null, meaning: '' }];
  return { state, sends, send, snapshot };
}

type Read = () => Promise<Word[]>;

function Screen({ read, language = 'en' }: { read: Read; language?: 'en' | 'es' }) {
  const { data } = useQuery({
    queryKey: wordKeys.text('t'),
    queryFn: async () => {
      const mark = journalMark();
      return { mark, words: await read() };
    },
    staleTime: 0,
    retry: false,
  });
  return data ? <Words {...data} language={language} /> : <p>carregando</p>;
}

function Words({ mark, words, language }: { mark: number; words: Word[]; language: 'en' | 'es' }) {
  const live = useLiveWords({ mark, language, words });
  const actions = useWordActions('en', 'words');
  return (
    <button type="button" onClick={() => actions.setStatus('cat', 'known')}>
      {live.map((word) => `${word.term}:${word.status}`).join()}
    </button>
  );
}

const app = (client: QueryClient, node: React.ReactNode) => (
  <QueryClientProvider client={client}>{node}</QueryClientProvider>
);
const text = () => screen.getByRole('button').textContent;
const choose = () => act(async () => screen.getByRole('button').click());

let stop: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  resetWordQueue();
});

afterEach(() => {
  cleanup();
  stop?.();
});

describe('palavras na tela', () => {
  it('leitura que saiu antes da gravação e chega depois não desfaz a escolha', async () => {
    const api = server();
    stop = createWordDelivery(api.send)(ME);
    const reads: (() => void)[] = [];
    // Cada leitura fotografa o servidor quando sai.
    const read: Read = () => {
      const seen = api.snapshot();
      return new Promise((resolve) => reads.push(() => resolve(seen)));
    };
    const client = new QueryClient();
    render(app(client, <Screen read={read} />));
    await act(async () => reads[0]?.());
    await waitFor(() => expect(text()).toBe('cat:new'));
    await choose();
    expect(text()).toBe('cat:known');

    // Outra leitura sai antes de o servidor gravar.
    act(() => void client.refetchQueries({ queryKey: wordKeys.all }));
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => api.sends[0]?.answer());
    // A entrega manda reler; a leitura velha chega primeiro, e a nova fica pendurada.
    await waitFor(() => expect(reads).toHaveLength(3));
    await act(async () => reads[1]?.());
    expect(text()).toBe('cat:known');
    await act(async () => reads[2]?.());
    expect(text()).toBe('cat:known');
  });

  it('a tela aberta com o envio pendurado mostra a escolha e, entregue, relê', async () => {
    const api = server();
    stop = createWordDelivery(api.send)(ME);
    const read: Read = async () => api.snapshot();
    const client = new QueryClient();
    const first = render(app(client, <Screen read={read} />));
    await waitFor(() => expect(text()).toBe('cat:new'));
    await choose();
    first.unmount();

    client.removeQueries();
    let reads = 0;
    render(
      app(
        client,
        <Screen
          read={() => {
            reads += 1;
            return read();
          }}
        />,
      ),
    );
    await waitFor(() => expect(text()).toBe('cat:known'));
    expect(api.state.status).toBe('new');
    await act(async () => api.sends[0]?.answer());
    await waitFor(() => expect(reads).toBe(2));
    expect(text()).toBe('cat:known');
  });

  it('recusada de vez, a tela volta ao servidor', async () => {
    const api = server();
    stop = createWordDelivery(api.send)(ME);
    render(app(new QueryClient(), <Screen read={async () => api.snapshot()} />));
    await waitFor(() => expect(text()).toBe('cat:new'));
    await choose();
    await act(async () => api.sends[0]?.answer('invalid'));
    await waitFor(() => expect(text()).toBe('cat:new'));
  });

  it('escolha de outro idioma não pinta a palavra igual', async () => {
    const api = server();
    stop = createWordDelivery(api.send)(ME);
    render(app(new QueryClient(), <Screen read={async () => api.snapshot()} language="es" />));
    await waitFor(() => expect(text()).toBe('cat:new'));
    await choose();
    expect(api.sends).toHaveLength(1);
    expect(text()).toBe('cat:new');
  });

  it('hidrata com o HTML do servidor e só depois aplica a escolha pendente', async () => {
    const api = server();
    const words = api.snapshot();
    const node = <Words mark={0} words={words} language="en" />;
    const host = document.createElement('div');
    host.innerHTML = renderToString(app(new QueryClient(), node));
    document.body.append(host);
    expect(host.textContent).toBe('cat:new');

    stop = createWordDelivery(api.send)(ME);
    getWordQueue()?.add({
      id: newId(),
      at: new Date().toISOString(),
      source: 'words',
      language: 'en',
      kind: 'status',
      terms: ['cat'],
      status: 'known',
    });
    const errors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(host, app(new QueryClient(), node), { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(host.textContent).toBe('cat:known');
    act(() => root?.unmount());
    host.remove();
  });

  it('ligar o envio duas vezes não abre outra fila; desligar e ligar de novo volta a enviar', async () => {
    const api = server();
    const start = createWordDelivery(api.send);
    const first = start(ME);
    expect(start(ME)).toBe(first);
    first();
    expect(getWordQueue()?.add({} as never)).toBe(false);
    stop = start(ME);
    render(app(new QueryClient(), <Screen read={async () => api.snapshot()} />));
    await waitFor(() => expect(text()).toBe('cat:new'));
    await choose();
    expect(api.sends).toHaveLength(1);
  });
});
