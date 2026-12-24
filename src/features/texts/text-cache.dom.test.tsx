import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { wordKeys } from '@/shared/lib/word-keys';
import { echoSaved, savedText } from './editor-fixtures';

vi.mock('./texts.server', () => ({
  saveText: vi.fn(),
  getText: vi.fn(),
  getNewTextData: vi.fn(),
  getTexts: vi.fn(),
  deleteText: vi.fn(async () => ({ status: 'ok' })),
  archiveText: vi.fn(),
  unarchiveText: vi.fn(),
}));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');
const { useTextActions } = await import('./use-text-actions');

// A visão de estudo do texto é lida por outra feature; aqui só o cache dela importa.
const studyView = textEntityKeys.study;
const STUDY = { status: 'found' as const };

afterEach(cleanup);

function clientWith(id: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(studyView(id), STUDY);
  queryClient.setQueryData(wordKeys.text(id), { status: 'found' });
  queryClient.setQueryData(wordKeys.dictionary('en'), { words: [] });
  return queryClient;
}

// As palavras de qualquer texto e o dicionário.
const wordQueries = (queryClient: QueryClient) => queryClient.getQueryCache().findAll({ queryKey: wordKeys.all });

describe('C-05: o texto tem uma raiz só no cache', () => {
  it('salvar no cadastro invalida a visão de estudo do texto', async () => {
    const text = savedText();
    vi.mocked(server.saveText).mockImplementation(async ({ data }) => ({
      status: 'saved',
      text: echoSaved(data as never, text.number),
      timingsDiscarded: [],
    }));
    const queryClient = clientWith(text.id);
    render(
      <QueryClientProvider client={queryClient}>
        <TextEditor source={{ kind: 'edit', text }} userTags={[]} crumb={<span>Textos</span>} />
      </QueryClientProvider>,
    );
    expect(queryClient.getQueryState(studyView(text.id))?.isInvalidated).toBe(false);
    expect(wordQueries(queryClient)).toHaveLength(2);
    const u = userEvent.setup();
    await u.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Salvo'));
    expect(queryClient.getQueryState(studyView(text.id))?.isInvalidated).toBe(true);
    // A visão de edição acabou de ser gravada com o resultado: a invalidação não a atinge.
    expect(queryClient.getQueryState(textEntityKeys.edit(text.id))?.isInvalidated).toBe(false);
    expect(wordQueries(queryClient)).toEqual([]);
  });

  it('apagar o texto remove a visão de estudo do cache', async () => {
    const id = 'texto-apagado';
    const queryClient = clientWith(id);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useTextActions({ show: vi.fn(), onLeave: vi.fn() }), { wrapper });
    expect(queryClient.getQueryData(studyView(id))).toBe(STUDY);
    expect(await result.current.remove(id)).toBe('deleted');
    expect(queryClient.getQueryData(studyView(id))).toBeUndefined();
    expect(wordQueries(queryClient)).toEqual([]);
  });
});
