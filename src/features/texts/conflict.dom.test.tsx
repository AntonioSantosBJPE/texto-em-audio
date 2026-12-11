import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocument } from '@/domain/texts';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { SaveTextInput } from './schemas';

// Borda: a rede.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const audioServer = await import('./audio.server');
const { TextEditor } = await import('./text-editor');

const send = vi.mocked(server.saveText);
const load = vi.mocked(server.getText);
let sent: SaveTextInput[];
let mine: TextDocument;
let theirs: TextDocument;

function renderEditor() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor source={{ kind: 'edit', text: mine }} userTags={[]} crumb={<span>Textos</span>} />
    </QueryClientProvider>,
  );
}

const user = () => userEvent.setup();
const title = () => screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement;
const status = () => screen.getByRole('status').textContent;
const lineTexts = () =>
  screen.queryAllByRole('button', { name: /^\d+ / }).map((b) => b.textContent?.replace(/^\d+/, ''));

// A outra aba já gravou a revisão 5.
beforeEach(() => {
  sent = [];
  mine = savedText({ revision: 1 });
  theirs = savedText({
    id: mine.id,
    revision: 5,
    number: mine.number,
    title: 'Título da outra aba',
    variants: [
      {
        id: mine.variants[0]?.id ?? '',
        label: '',
        audioFileId: null,
        fullTranslation: '',
        sentences: [
          {
            id: mine.variants[0]?.sentences[0]?.id ?? '',
            original: 'Outra frase.',
            endsParagraph: true,
            translation: '',
            note: '',
            startMs: null,
            endMs: null,
          },
        ],
      },
    ],
  });
  send.mockImplementation(async ({ data }) => {
    const input = data as SaveTextInput;
    sent.push(input);
    if (input.revision !== theirs.revision) return { status: 'conflict', currentRevision: theirs.revision };
    return { status: 'saved', text: echoSaved(input), timingsDiscarded: [] };
  });
  load.mockResolvedValue({ status: 'found', text: theirs, userTags: [], markOffsetMs: 150 });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function conflict(u: ReturnType<typeof user>) {
  await u.type(title(), ' (minha)');
  await u.click(screen.getByRole('button', { name: 'Salvar' }));
  return screen.findByRole('alert');
}

describe('C-17: outra aba salvou', () => {
  it('mostra o aviso, mantém o que está na tela e não diz que salvou', async () => {
    const u = user();
    renderEditor();
    const banner = await conflict(u);
    expect(banner.textContent).toContain('Este texto foi salvo em outra aba.');
    expect(banner.textContent).toContain('O que você fez aqui continua na tela, mas ainda não foi salvo.');
    expect(title().value).toBe('Oliver Grant (minha)');
    expect(status()).toBe('Mudanças não salvas');
    expect(load).not.toHaveBeenCalled();
  });

  it('"Salvar a minha" reenvia o que está na tela sobre a revisão do servidor', async () => {
    const u = user();
    renderEditor();
    await conflict(u);
    await u.click(screen.getByRole('button', { name: 'Salvar a minha' }));
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect(sent.map((input) => input.revision)).toEqual([1, 5]);
    expect(sent[1]?.title).toBe('Oliver Grant (minha)');
    expect(sent[1]?.variants[0]?.sentences.map((s) => s.original)).toEqual(['I am Oliver.', 'I am a nurse.']);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('"Carregar a versão salva" refaz a consulta dos áudios do texto', async () => {
    const u = user();
    renderEditor();
    await conflict(u);
    const before = vi.mocked(audioServer.getTextAudios).mock.calls.length;
    await u.click(screen.getByRole('button', { name: 'Carregar a versão salva' }));
    await waitFor(() => expect(vi.mocked(audioServer.getTextAudios).mock.calls.length).toBeGreaterThan(before));
  });

  it('"Carregar a versão salva" descarta o que está na tela e mostra a do servidor, sem enviar nada', async () => {
    const u = user();
    renderEditor();
    await conflict(u);
    await u.click(screen.getByRole('button', { name: 'Carregar a versão salva' }));
    await waitFor(() => expect(title().value).toBe('Título da outra aba'));
    expect(lineTexts()).toEqual(['Outra frase.']);
    expect(status()).toBe('Salvo');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sent).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(title()));
    // Depois de carregar, salvar de novo parte da revisão carregada.
    await u.type(title(), '!');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.revision).toBe(5);
    expect(sent[1]?.title).toBe('Título da outra aba!');
  });

  it('axe sem violações com o aviso aberto', async () => {
    const u = user();
    const { container } = renderEditor();
    await conflict(u);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('C-14: outra aba apagou o texto', () => {
  beforeEach(() => {
    send.mockResolvedValue({ status: 'not-found' });
  });

  it('mostra o aviso do protótipo, mantém o conteúdo e desliga o Salvar (sem "Não foi possível salvar")', async () => {
    const u = user();
    const { container } = renderEditor();
    const banner = await conflict(u);
    expect(banner.textContent).toContain('Este texto foi apagado.');
    expect(banner.textContent).toContain(
      'O que você fez aqui continua na tela, mas não pode mais ser salvo. Copie o que quiser guardar.',
    );
    expect(title().value).toBe('Oliver Grant (minha)');
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(status()).toBe('Mudanças não salvas');
    expect(screen.queryByRole('button', { name: 'Carregar a versão salva' })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('"Carregar a versão salva" depois de apagado cai no mesmo aviso, sem perder a tela', async () => {
    send.mockImplementation(async () => ({ status: 'conflict', currentRevision: 5 }));
    load.mockResolvedValue({ status: 'not-found' });
    const u = user();
    renderEditor();
    await conflict(u);
    await u.click(screen.getByRole('button', { name: 'Carregar a versão salva' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Este texto foi apagado.'));
    expect(title().value).toBe('Oliver Grant (minha)');
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
