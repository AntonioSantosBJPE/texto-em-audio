import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadStudyReading } from './queries';

const words = vi.hoisted(() => ({ fetch: (): Promise<unknown> => Promise.resolve('cores') }));
vi.mock('./study.server', () => ({ getStudyText: () => Promise.resolve({ status: 'not-found' }) }));
vi.mock('@/shared/components/markdown-notes', () => ({ preloadNotes: () => Promise.resolve() }));
vi.mock('@/shared/words/queries', () => ({
  textWordsQueryOptions: (id: string) => ({ queryKey: ['words', id], queryFn: () => words.fetch() }),
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const open = async (client: QueryClient) => {
  let done = false;
  void loadStudyReading(client, 't').then(() => {
    done = true;
  });
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(300);
  return () => done;
};

test('palavras rápidas já estão no cache quando a tela abre', async () => {
  words.fetch = () => new Promise((resolve) => setTimeout(resolve, 100, 'cores'));
  const client = new QueryClient();
  expect((await open(client))()).toBe(true);
  expect(client.getQueryData(['words', 't'])).toBe('cores');
});

test('palavras que demoram não seguram a tela, e no servidor a consulta pendente não vai no HTML', async () => {
  words.fetch = () => new Promise(() => {});
  const client = new QueryClient();
  expect((await open(client))()).toBe(true);
  expect(client.getQueryCache().find({ queryKey: ['words', 't'] })).toBeUndefined();
});

test('no navegador a consulta que demora continua em voo, para a tela recebê-la', async () => {
  words.fetch = () => new Promise(() => {});
  vi.stubGlobal('window', {});
  const client = new QueryClient();
  expect((await open(client))()).toBe(true);
  expect(client.getQueryState(['words', 't'])?.fetchStatus).toBe('fetching');
  vi.unstubAllGlobals();
});
