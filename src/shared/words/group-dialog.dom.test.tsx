import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WordStatus } from '@/domain/words/count';
import type { Word } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';

const server = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getTextWords: vi.fn(),
  getTriage: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('./words.server', () => server);

const { GroupDialog } = await import('./group-dialog');
const { startWordDelivery } = await import('./word-delivery');
const { getWordQueue, resetWordQueue } = await import('./word-queue');

const ME = newId();
const word = (term: string, extra: Partial<Word> = {}): Word => ({
  term,
  status: 'new' as WordStatus,
  baseTerm: null,
  meaning: '',
  ...extra,
});
const dictionary = (...words: Word[]) => ({ language: 'en', languages: ['en'], tags: [], words });

function open(props: { term?: string; suggestion?: string | null } = {}) {
  const onOpenChange = vi.fn();
  const onGrouped = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GroupDialog
        term={props.term ?? 'am'}
        language="en"
        suggestion={props.suggestion === undefined ? 'be' : props.suggestion}
        open
        onOpenChange={onOpenChange}
        onGrouped={onGrouped}
        source="triage"
      />
    </QueryClientProvider>,
  );
  return { onOpenChange, onGrouped, user: userEvent.setup() };
}
// O que está na fila do aparelho, sem o que varia a cada vez.
const queued = () =>
  getWordQueue()
    ?.getView()
    .pending.map(({ id: _id, at: _at, ...op }) => op);
const search = () => screen.findByRole('textbox', { name: 'Buscar ou digitar a palavra base' });

beforeEach(() => {
  localStorage.clear();
  resetWordQueue();
  server.getDictionary.mockReset();
  server.getDictionary.mockResolvedValue(
    dictionary(word('am'), word('be', { status: 'known' }), word('is', { baseTerm: 'be' }), word('bee')),
  );
  // Nunca responde: a escolha fica na fila, onde o teste a lê.
  server.applyWordOp.mockReset();
  server.applyWordOp.mockReturnValue(new Promise(() => {}));
  startWordDelivery(ME);
});
afterEach(() => {
  cleanup();
  startWordDelivery(ME)();
  resetWordQueue();
});

describe('"Agrupar com…"', () => {
  it('a sugestão vem primeiro, com o status e as formas; escolher põe na fila com o status da base', async () => {
    const { user, onOpenChange, onGrouped } = open();
    const option = await screen.findByRole('button', { name: /^be/ });
    expect(option.textContent).toBe('beconhecida · 1 forma');
    expect(screen.queryByRole('button', { name: /^bee/ })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(option);
    expect(queued()).toEqual([
      { kind: 'group', term: 'am', baseTerm: 'be', baseStatus: 'known', source: 'triage', language: 'en' },
    ]);
    expect(onGrouped).toHaveBeenCalledWith('be');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('o que não existe pode ser criado, também com Enter no campo', async () => {
    const { user, onGrouped } = open({ suggestion: null });
    await user.type(await search(), 'Was');
    expect(screen.getByRole('button', { name: /Criar “was”/ }).textContent).toContain('com o status de “am”');
    await user.keyboard('{Enter}');
    expect(onGrouped).toHaveBeenCalledWith('was');
    expect(queued()).toMatchObject([{ kind: 'group', baseTerm: 'was' }]);
  });

  it('a palavra já agrupada mostra a base e separa', async () => {
    const { user, onOpenChange } = open({ term: 'is', suggestion: null });
    expect(await screen.findByRole('heading', { name: '“is” é forma de “be”' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Separar' }));
    expect(queued()).toMatchObject([{ kind: 'ungroup', term: 'is' }]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('falha ao ler o dicionário: avisa dentro do diálogo e tenta de novo', async () => {
    server.getDictionary.mockRejectedValueOnce(new Error('rede'));
    const { user } = open();
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar o dicionário.');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^be/ })).toBeTruthy());
    expect(queued()).toEqual([]);
  });

  it('palavra com mais de 64 caracteres: diz o limite e não oferece criar', async () => {
    const { user, onGrouped } = open({ suggestion: null });
    const field = await search();
    await user.click(field);
    await user.paste('a'.repeat(65));
    expect(screen.getByRole('alert').textContent).toBe('A palavra tem no máximo 64 caracteres.');
    expect(screen.queryByRole('button', { name: /Criar/ })).toBeNull();
    await user.keyboard('{Enter}');
    expect(onGrouped).not.toHaveBeenCalled();
    await user.keyboard('{Backspace}');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: /Criar/ })).toBeTruthy();
  });
});
