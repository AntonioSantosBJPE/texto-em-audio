import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render as renderPlain, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { VocabularySlot } from './vocabulary-slot';

const lazy = vi.hoisted(() => ({ module: null as unknown, failed: true, load: vi.fn() }));
vi.mock('@/shared/lib/use-lazy-module', () => ({ useLazyModule: () => lazy }));
vi.mock('@/shared/words/queries', () => ({
  textWordsQueryOptions: (id: string) => ({ queryKey: ['words', id], queryFn: () => new Promise(() => {}) }),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));

let client = new QueryClient();
beforeEach(() => {
  client = new QueryClient();
});
afterEach(cleanup);

const render = (ui: ReactElement) => renderPlain(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

function loaded(statuses: string[]) {
  const words = statuses.map((status, i) => ({ term: `w${i}`, baseTerm: null, status, inText: true }));
  client.setQueryData(['words', 't'], { status: 'found', mark: 0, words });
}

test('o bloco que não baixou avisa e o "Tentar de novo" pede outra vez', async () => {
  render(<VocabularySlot textId="t" language="en" userId="u" />);
  expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar o vocabulário.');
  const retry = screen.getByRole('button', { name: 'Tentar de novo Não foi possível carregar o vocabulário.' });
  expect(retry.textContent).toBe('Tentar de novo');
  await userEvent.click(retry);
  expect(lazy.load).toHaveBeenCalledOnce();
});

test('com a rede de volta o bloco que falhou tenta sozinho uma vez, sem mexer no foco', () => {
  lazy.failed = true;
  lazy.load.mockClear();
  render(
    <>
      <input aria-label="outro" />
      <VocabularySlot textId="t" language="en" userId="u" />
    </>,
  );
  const other = screen.getByRole('textbox', { name: 'outro' });
  other.focus();
  expect(lazy.load).not.toHaveBeenCalled();
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('online'));
  expect(lazy.load).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(other);
});

test('enquanto o bloco não chega, o lugar dele fica ocupado', () => {
  lazy.failed = false;
  render(<VocabularySlot textId="t" language="en" userId="u" />);
  expect(screen.getByRole('status', { name: 'Carregando o vocabulário' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Vocabulário' })).toBeTruthy();
});

// A tela já tem as palavras: o cartão não espera o arquivo do bloco, e a altura certa sai daí.
test('com as palavras na carga da tela o cartão sai pronto antes de o bloco chegar, mesmo se ele falhar', () => {
  lazy.failed = true;
  loaded(['new', 'known']);
  render(<VocabularySlot textId="t" language="en" userId="u" />);
  expect(screen.getByRole('link', { name: /1 nova · revisar triagem/ })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
});

test('sem palavra nova o cartão não traz o atalho', () => {
  lazy.failed = false;
  loaded(['known', 'ignored']);
  render(<VocabularySlot textId="t" language="en" userId="u" />);
  expect(screen.getByRole('heading', { name: 'Vocabulário' })).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
});

test('texto sem palavra nenhuma não reserva lugar', () => {
  lazy.failed = false;
  loaded([]);
  const { container } = render(<VocabularySlot textId="t" language="en" userId="u" />);
  expect(container.innerHTML).toBe('');
});
