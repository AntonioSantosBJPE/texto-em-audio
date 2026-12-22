import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Cada teste com o módulo do zero: o que foi baixado fica em estado de módulo.
beforeEach(() => vi.resetModules());
afterEach(() => {
  cleanup();
  vi.doUnmock('./markdown-body');
});

const NOTE = 'um **forte**';
const load = () => import('./markdown-notes');

describe('1.11c: o código das notas que ainda não chegou', () => {
  it('mostra o texto simples e, quando o código chega, o Markdown', async () => {
    // O código fica retido até o teste soltar.
    let arrive: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    vi.doMock('./markdown-body', async () => {
      await gate;
      return vi.importActual('./markdown-body');
    });
    const { MarkdownNotes, preloadNotes } = await load();
    const { container } = await act(async () => render(<MarkdownNotes>{NOTE}</MarkdownNotes>));
    expect(container.textContent).toBe(NOTE);
    expect(container.querySelector('p')?.className).toContain('whitespace-pre-line');
    await act(async () => {
      arrive();
      await preloadNotes();
    });
    await vi.waitFor(() => expect(container.querySelector('strong')?.textContent).toBe('forte'));
    expect(container.textContent).toBe('um forte');
  });

  it('com o código carregado de antemão, desenha o Markdown de uma vez', async () => {
    const { MarkdownNotes, preloadNotes } = await load();
    await preloadNotes();
    const { container } = render(<MarkdownNotes>{NOTE}</MarkdownNotes>);
    expect(container.querySelector('strong')?.textContent).toBe('forte');
  });

  it('se ele não chega: texto simples sem erro, e a chamada seguinte tenta de novo', async () => {
    let attempts = 0;
    vi.doMock('./markdown-body', () => {
      attempts += 1;
      throw new Error('sem o pedaço');
    });
    const { MarkdownNotes, preloadNotes } = await load();
    await expect(preloadNotes()).resolves.toBeUndefined();
    const { container } = await act(async () => render(<MarkdownNotes>{NOTE}</MarkdownNotes>));
    expect(container.textContent).toBe(NOTE);
    expect(container.querySelector('strong')).toBeNull();
    expect(attempts).toBe(1);

    await preloadNotes();
    expect(attempts).toBe(2);
  });
});
