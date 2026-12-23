import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { SaveTextInput } from './schemas';

// Borda: a rede.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');

const send = vi.mocked(server.saveText);
let sent: SaveTextInput[];
let atRisk: string[];
const finished = vi.fn();

function renderEditor() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor source={{ kind: 'edit', text: savedText() }} userTags={[]} crumb={<span>Textos</span>} />
    </QueryClientProvider>,
  );
}

const title = () => screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement;
const status = () => document.querySelector('footer [role=status]')?.textContent;
const save = () => screen.getByRole('button', { name: 'Salvar' });
const dialog = () => screen.findByRole('alertdialog', { name: 'Salvar e tirar cards?' });

beforeEach(() => {
  sent = [];
  atRisk = ['019f0000-0000-7000-8000-000000000001', '019f0000-0000-7000-8000-000000000002'];
  send.mockImplementation(async ({ data }) => {
    const input = data as SaveTextInput;
    sent.push(input);
    const acknowledged = new Set<string>(input.cardsAcknowledged ?? []);
    if (!atRisk.every((id) => acknowledged.has(id))) return { status: 'cards-at-risk', sentenceIds: atRisk };
    return { status: 'saved', text: echoSaved(input), timingsDiscarded: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('2.1a, C-04: aviso antes de perder cards', () => {
  it('sem card a perder, salva sem perguntar', async () => {
    const user = userEvent.setup();
    atRisk = [];
    renderEditor();
    await user.type(title(), ' novo');
    await user.click(save());
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it('avisa quantas frases; "Voltar ao texto" não grava e mantém o documento sujo', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(title(), ' novo');
    await user.click(save());
    const box = await dialog();
    expect(box.textContent).toContain(
      '2 frases que saíram deste texto estão nos cards. Ao salvar, os cards delas saem também; o histórico fica.',
    );
    expect(await axeViolations(box)).toEqual([]);
    await user.click(within(box).getByRole('button', { name: 'Voltar ao texto' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(sent).toHaveLength(1);
    expect(status()).toBe('Mudanças não salvas');
    expect(title().value).toBe('Oliver Grant novo');
  });

  it('"Salvar" repete o envio com os IDs aceitos e grava', async () => {
    const user = userEvent.setup();
    atRisk = atRisk.slice(0, 1);
    renderEditor();
    await user.type(title(), ' novo');
    await user.click(save());
    const box = await dialog();
    expect(box.textContent).toContain('1 frase que saiu deste texto está nos cards.');
    await user.click(within(box).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ ...sent[0], cardsAcknowledged: atRisk });
  });

  it('"Próximo" confirmado no aviso grava e avança', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(title(), ' novo');
    await user.click(screen.getByRole('button', { name: 'Próximo: traduções' }));
    await user.click(within(await dialog()).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('button', { name: 'Próximo: áudio' })).toBeTruthy();
  });

  it('"Concluir" confirmado no aviso grava e volta à lista', async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <TextEditor
          source={{ kind: 'edit', text: savedText() }}
          userTags={[]}
          crumb={<span>Textos</span>}
          step={3}
          onStepChange={() => undefined}
          onFinish={finished}
        />
      </QueryClientProvider>,
    );
    // O título fica no passo 1, montado e escondido: digitar nele suja o documento.
    const field = document.getElementById('text-title') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'Outro título' } });
    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    await user.click(within(await dialog()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(finished).toHaveBeenCalledTimes(1));
  });
});
