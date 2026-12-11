import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource } from './editor-model';
import type { SaveTextInput } from './schemas';

// Borda: a rede. E um contador na linha da frase, para provar o que não se redesenha.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
// Cada desenho de uma linha chama cn uma vez: contar aqui prova o que o memo da linha poupa.
const renders = vi.hoisted(() => ({ rows: 0 }));
vi.mock('@/shared/lib/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib/utils')>();
  return {
    ...actual,
    cn: (...args: Parameters<typeof actual.cn>) => {
      renders.rows++;
      return actual.cn(...args);
    },
  };
});
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');

const send = vi.mocked(server.saveText);
let sent: SaveTextInput[];

function renderEditor(source: EditorSource) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor source={source} userTags={[]} crumb={<span>Textos</span>} />
    </QueryClientProvider>,
  );
}

const NEW: EditorSource = {
  kind: 'new',
  id: '0190a000-0000-7000-8000-000000000001',
  language: 'en',
  translationLanguage: 'pt-BR',
};
const TEXT = 'I am Oliver Grant. I am a nurse.\n\nMy sister is a girl. She is brave.';
const user = () => userEvent.setup();
const lines = () => screen.getAllByRole('button', { name: /^\d+ / });
const lineTexts = () => lines().map((line) => line.textContent?.replace(/^\d+/, ''));
const line = (n: number) => lines()[n - 1] as HTMLElement;
const status = () => screen.getByRole('status').textContent;

async function pasteAndDivide(u: ReturnType<typeof user>, text = TEXT) {
  await u.click(screen.getByRole('textbox', { name: 'Texto completo' }));
  await u.paste(text);
  await u.click(screen.getByRole('button', { name: 'Dividir em frases' }));
}

beforeEach(() => {
  sent = [];
  renders.rows = 0;
  send.mockImplementation(async ({ data }) => {
    sent.push(data as SaveTextInput);
    return { status: 'saved', text: echoSaved(data as SaveTextInput), timingsDiscarded: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-11: colar, dividir, juntar, cortar, editar e apagar', () => {
  it('colar e dividir mostra as frases e leva o foco à primeira', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u);
    expect(lineTexts()).toEqual(['I am Oliver Grant.', 'I am a nurse.', 'My sister is a girl.', 'She is brave.']);
    await waitFor(() => expect(document.activeElement).toBe(line(1)));
    expect(status()).toBe('Mudanças não salvas');
  });

  it('juntar com a anterior: o foco vai para a frase resultante; a primeira não tem o botão', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u);
    await u.click(line(1));
    expect(screen.queryByRole('button', { name: 'Juntar com a anterior' })).toBeNull();
    await u.click(line(2));
    await u.click(screen.getByRole('button', { name: 'Juntar com a anterior' }));
    expect(lineTexts()).toEqual(['I am Oliver Grant. I am a nurse.', 'My sister is a girl.', 'She is brave.']);
    await waitFor(() => expect(document.activeElement).toBe(line(1)));
  });

  it('cortar no ponto escolhido: cada botão diz "Dividir depois de X"; o foco vai para a primeira parte', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u);
    await u.click(line(2));
    await u.click(screen.getByRole('button', { name: 'Dividir' }));
    const cuts = screen
      .getAllByRole('button', { name: /^Dividir depois de / })
      .map((b) => b.getAttribute('aria-label'));
    expect(cuts).toEqual(['Dividir depois de I', 'Dividir depois de am', 'Dividir depois de a']);
    await u.click(screen.getByRole('button', { name: 'Dividir depois de am' }));
    expect(lineTexts()).toEqual(['I am Oliver Grant.', 'I am', 'a nurse.', 'My sister is a girl.', 'She is brave.']);
    await waitFor(() => expect(document.activeElement).toBe(line(2)));
  });

  it('só por teclado: Tab chega à frase, Enter abre, Tab chega à ação, Enter aplica, e o foco não se perde', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u);
    line(2).focus();
    await u.keyboard('{Enter}');
    expect(line(2).getAttribute('aria-expanded')).toBe('true');
    await u.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Juntar com a anterior' }));
    await u.keyboard('{Enter}');
    expect(lineTexts()[0]).toBe('I am Oliver Grant. I am a nurse.');
    await waitFor(() => expect(document.activeElement).toBe(line(1)));
    // Setas sobem e descem entre as frases.
    await u.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(line(2));
    await u.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(line(1));
  });

  it('editar: o texto novo vale, Enter aplica, Esc cancela e devolve o foco à frase', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u);
    await u.click(line(4));
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    const box = screen.getByRole('textbox', { name: 'Frase 4' });
    await waitFor(() => expect(document.activeElement).toBe(box));
    await u.clear(box);
    await u.type(box, 'She is very brave.{Enter}');
    expect(lineTexts()[3]).toBe('She is very brave.');
    await waitFor(() => expect(document.activeElement).toBe(line(4)));

    await u.click(line(4));
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    await u.type(screen.getByRole('textbox', { name: 'Frase 4' }), ' XXX');
    await u.keyboard('{Escape}');
    expect(lineTexts()[3]).toBe('She is very brave.');
    await waitFor(() => expect(document.activeElement).toBe(line(4)));
    expect(line(4).getAttribute('aria-expanded')).toBe('false');
  });

  it('apagar: o foco vai para a frase que ocupa o lugar (ou a anterior, se era a última); o fim de parágrafo passa para a anterior', async () => {
    const u = user();
    renderEditor(NEW);
    await u.type(screen.getByRole('textbox', { name: 'Título' }), 'T');
    await pasteAndDivide(u);
    await u.click(line(2));
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    expect(lineTexts()).toEqual(['I am Oliver Grant.', 'My sister is a girl.', 'She is brave.']);
    await waitFor(() => expect(document.activeElement).toBe(line(2)));
    await u.click(line(3));
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    await waitFor(() => expect(document.activeElement).toBe(line(2)));
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.variants[0]?.sentences.map((s) => [s.original, s.endsParagraph])).toEqual([
      ['I am Oliver Grant.', true],
      ['My sister is a girl.', true],
    ]);
  });

  it('apagar a última frase que sobra deixa a variante sem frases e leva o foco a "Editar texto completo"', async () => {
    const u = user();
    renderEditor(NEW);
    await pasteAndDivide(u, 'Só uma.');
    await u.click(line(1));
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    expect(screen.queryAllByRole('button', { name: /^\d+ / })).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Editar texto completo' }));
  });

  it('abrir uma frase não redesenha as outras, e digitar no título não redesenha nenhuma', async () => {
    const u = user();
    const text = Array.from({ length: 200 }, (_, i) => `Frase número ${i + 1}.`).join(' ');
    renderEditor(NEW);
    await pasteAndDivide(u, text);
    expect(lines()).toHaveLength(200);
    const title = screen.getByRole('textbox', { name: 'Título' });
    await u.type(title, 'a');
    renders.rows = 0;
    await u.type(title, 'bcd');
    expect(renders.rows).toBeLessThan(100);
    await u.click(line(5));
    expect(renders.rows).toBeLessThan(100);
  });
});

describe('C-12: Editar texto completo', () => {
  async function savedEditor() {
    const text = savedText();
    renderEditor({ kind: 'edit', text });
    return text;
  }

  it('avisa que os ajustes à mão se perdem; Cancelar volta às frases como estavam, sem mudar nada', async () => {
    const u = user();
    const text = await savedEditor();
    expect(status()).toBe('Salvo');
    await u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    const box = screen.getByRole('textbox', { name: 'Texto completo' }) as HTMLTextAreaElement;
    expect(box.value).toBe('I am Oliver. I am a nurse.');
    expect(screen.getByText(/Os ajustes feitos à mão se perdem/)).toBeTruthy();
    await u.type(box, ' Mais um texto.');
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(lineTexts()).toEqual(['I am Oliver.', 'I am a nurse.']);
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.variants[0]?.sentences.map((s) => s.id)).toEqual(text.variants[0]?.sentences.map((s) => s.id));
  });

  it('abrir e cancelar sem digitar não deixa a tela com mudanças não salvas', async () => {
    const u = user();
    await savedEditor();
    await u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(status()).toBe('Salvo');
  });

  it('Dividir de novo refaz as frases (novas, sem ID) a partir do texto', async () => {
    const u = user();
    await savedEditor();
    await u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    const box = screen.getByRole('textbox', { name: 'Texto completo' });
    await u.clear(box);
    await u.type(box, 'One. Two. Three.');
    await u.click(screen.getByRole('button', { name: 'Dividir de novo' }));
    expect(lineTexts()).toEqual(['One.', 'Two.', 'Three.']);
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.variants[0]?.sentences.map((s) => s.id)).toEqual([undefined, undefined, undefined]);
  });

  it('texto alterado e não dividido impede salvar', async () => {
    const u = user();
    await savedEditor();
    await u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    await u.type(screen.getByRole('textbox', { name: 'Texto completo' }), ' Nova.');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(sent).toHaveLength(0);
    expect(within(screen.getByRole('alert')).getByText).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Divida o texto em frases antes de salvar.');
  });
});

describe('acessibilidade das frases', () => {
  it.each(['claro', 'escuro'])('axe sem violações com frase aberta nos três modos, tema %s', async (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'escuro');
    const u = user();
    const { container } = renderEditor(NEW);
    await pasteAndDivide(u);
    await u.click(line(2));
    expect(await axeViolations(container)).toEqual([]);
    await u.click(screen.getByRole('button', { name: 'Dividir' }));
    expect(await axeViolations(container)).toEqual([]);
    await u.keyboard('{Escape}');
    await u.click(line(2));
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    expect(await axeViolations(container)).toEqual([]);
    document.documentElement.classList.remove('dark');
  });
});
