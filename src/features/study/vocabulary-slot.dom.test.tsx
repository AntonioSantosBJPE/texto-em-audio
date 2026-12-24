import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { VocabularySlot } from './vocabulary-slot';

const lazy = vi.hoisted(() => ({ module: null as unknown, failed: true, load: vi.fn() }));
vi.mock('@/shared/lib/use-lazy-module', () => ({ useLazyModule: () => lazy }));

afterEach(cleanup);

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
