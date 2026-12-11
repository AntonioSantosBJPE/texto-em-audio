import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource } from './editor-model';
import { textKeys } from './queries';
import type { SaveTextInput } from './schemas';

// Borda: a rede (server functions).
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');

const send = vi.mocked(server.saveText);

// Envio controlado: cada chamada fica aberta até o teste responder.
type Call = { input: SaveTextInput; ok: (text?: TextDocument) => void; fail: () => void };
let calls: Call[];

function stubSend() {
  send.mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        const input = data as SaveTextInput;
        calls.push({
          input,
          ok: (text) => resolve({ status: 'saved', text: text ?? echoSaved(input), timingsDiscarded: [] }),
          fail: () => reject(new Error('rede')),
        });
      }),
  );
}

const NEW_SOURCE: EditorSource = { kind: 'new', id: newId(), language: 'en', translationLanguage: 'pt-BR' };
let queryClient: QueryClient;

function renderEditor(source: EditorSource = NEW_SOURCE, onSaved?: (text: TextDocument) => void) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor source={source} userTags={[]} crumb={<span>Textos</span>} {...(onSaved ? { onSaved } : {})} />
    </QueryClientProvider>,
  );
}

const user = () => userEvent.setup();
const status = () => screen.getByRole('status').textContent;
const saveButton = () => screen.getByRole('button', { name: 'Salvar' });
const title = () => screen.getByRole('textbox', { name: 'Título' });
const fullText = () => screen.getByRole('textbox', { name: 'Texto completo' });

beforeEach(() => {
  calls = [];
  stubSend();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-15: Salvar recusa o que está incompleto', () => {
  it('sem título: não envia, mostra a mensagem e leva o foco ao título', async () => {
    renderEditor();
    await user().click(saveButton());
    expect(send).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toBe('Dê um título ao texto.');
    await waitFor(() => expect(document.activeElement).toBe(title()));
    expect(title().getAttribute('aria-invalid')).toBe('true');
  });

  it('a mensagem do título some quando a pessoa digita', async () => {
    const u = user();
    renderEditor();
    await u.click(saveButton());
    await screen.findByRole('alert');
    await u.type(title(), 'A');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('texto colado e não dividido: não envia, mostra "Divida o texto em frases antes de salvar" e foca o texto', async () => {
    const u = user();
    renderEditor();
    await u.type(title(), 'Meu texto');
    await u.click(fullText());
    await u.paste('Hello there. How are you?');
    await u.click(saveButton());
    expect(send).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toBe('Divida o texto em frases antes de salvar.');
    await waitFor(() => expect(document.activeElement).toBe(fullText()));
  });

  it('o limite de notas e de título só aparece como erro quando estoura; sem a frase fixa de limite', async () => {
    renderEditor();
    expect(screen.queryByText(/caracteres no máximo/)).toBeNull();
    fireEvent.change(title(), { target: { value: 'T'.repeat(121) } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Notas do texto' }), {
      target: { value: 'n'.repeat(20_001) },
    });
    await user().click(saveButton());
    expect(send).not.toHaveBeenCalled();
    const messages = (await screen.findAllByRole('alert')).map((alert) => alert.textContent);
    expect(messages).toContain('O título aceita até 120 caracteres.');
    expect(messages).toContain('As notas aceitam até 20 mil caracteres.');
  });

  it('só título (variante sem frases) pode ser salvo', async () => {
    const u = user();
    renderEditor();
    await u.type(title(), 'Só o título');
    await u.click(saveButton());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input).toMatchObject({ title: 'Só o título', revision: 0, variants: [{ sentences: [] }] });
  });
});

describe('rodapé: estados', () => {
  it('Nada salvo ainda → Mudanças não salvas → Salvando… (botão desabilitado) → Salvo', async () => {
    const u = user();
    renderEditor();
    expect(status()).toBe('Nada salvo ainda');
    await u.type(title(), 'A');
    expect(status()).toBe('Mudanças não salvas');
    await u.click(saveButton());
    await waitFor(() => expect(status()).toBe('Salvando…'));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    calls[0]?.ok();
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('texto salvo abre como Salvo, com o número, e uma mudança leva a Mudanças não salvas', async () => {
    renderEditor({ kind: 'edit', text: savedText({ number: 21 }) });
    expect(status()).toBe('Salvo');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Editar texto');
    expect(screen.getByText('#021')).toBeTruthy();
    await user().type(title(), '!');
    expect(status()).toBe('Mudanças não salvas');
  });

  it('o primeiro Salvar muda o título da tela para Editar texto e guarda o texto no cache', async () => {
    const u = user();
    const onSaved = vi.fn();
    renderEditor(NEW_SOURCE, onSaved);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Novo texto');
    await u.type(title(), 'A');
    await u.click(saveButton());
    calls[0]?.ok(echoSaved(calls[0].input, 5));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Editar texto'));
    expect(screen.getByText('#005')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: NEW_SOURCE.kind === 'new' ? NEW_SOURCE.id : '' }),
      { next: null, finish: false, clean: true },
    );
    expect(
      queryClient.getQueryData<{ text: TextDocument }>(textKeys.detail(onSaved.mock.calls[0]?.[0].id))?.text.number,
    ).toBe(5);
  });
});

describe('C-16: falha, envio e clique duplo', () => {
  it('a falha mantém tudo na tela e Salvar de novo grava', async () => {
    const u = user();
    renderEditor();
    await u.type(title(), 'Meu texto');
    await u.type(screen.getByRole('textbox', { name: 'Notas do texto' }), 'uma nota');
    await u.click(saveButton());
    calls[0]?.fail();
    await waitFor(() => expect(status()).toBe('Não foi possível salvar'));
    expect((title() as HTMLInputElement).value).toBe('Meu texto');
    expect((screen.getByRole('textbox', { name: 'Notas do texto' }) as HTMLTextAreaElement).value).toBe('uma nota');
    await u.click(saveButton());
    expect(calls).toHaveLength(2);
    expect(calls[1]?.input).toMatchObject({ title: 'Meu texto', notes: 'uma nota', revision: 0 });
    calls[1]?.ok();
    await waitFor(() => expect(status()).toBe('Salvo'));
  });

  it('o que se digita durante o envio não se perde e não aparece como salvo', async () => {
    const u = user();
    renderEditor();
    await u.type(title(), 'Antes');
    await u.click(saveButton());
    await u.type(title(), ' e depois');
    expect(calls[0]?.input.title).toBe('Antes');
    calls[0]?.ok();
    await waitFor(() => expect(saveButton().hasAttribute('disabled')).toBe(false));
    expect((title() as HTMLInputElement).value).toBe('Antes e depois');
    expect(status()).toBe('Mudanças não salvas');
    // O próximo Salvar parte da versão que o servidor devolveu.
    await u.click(saveButton());
    expect(calls[1]?.input).toMatchObject({ title: 'Antes e depois', revision: 1 });
  });

  it('clique duplo em Salvar gera um envio', async () => {
    const u = user();
    renderEditor();
    await u.type(title(), 'A');
    await u.dblClick(saveButton());
    expect(calls).toHaveLength(1);
  });

  it('a resposta atualiza só IDs, número e versão: o que mudou durante o envio fica, e o próximo envio leva os IDs novos', async () => {
    const text = savedText();
    renderEditor({ kind: 'edit', text });
    const u = user();
    await u.type(title(), '!');
    await u.click(saveButton());
    expect(calls[0]?.input.variants[0]?.sentences.map((s) => s.id)).toEqual(
      text.variants[0]?.sentences.map((s) => s.id),
    );
    await u.type(title(), '?');
    const fromServer = echoSaved(calls[0]?.input as SaveTextInput, 9);
    const renewed = {
      ...fromServer,
      variants: fromServer.variants.map((v) => ({
        ...v,
        id: newId(),
        sentences: v.sentences.map((s) => ({ ...s, id: newId() })),
      })),
    };
    calls[0]?.ok(renewed);
    await waitFor(() => expect(saveButton().hasAttribute('disabled')).toBe(false));
    expect((title() as HTMLInputElement).value).toBe('Oliver Grant!?');
    expect(screen.getByText('#009')).toBeTruthy();
    await u.click(saveButton());
    expect(calls[1]?.input.revision).toBe(2);
    expect(calls[1]?.input.variants[0]?.id).toBe(renewed.variants[0]?.id);
    expect(calls[1]?.input.variants[0]?.sentences.map((s) => s.id)).toEqual(
      renewed.variants[0]?.sentences.map((s) => s.id),
    );
  });

  it('dois cliques no mesmo instante, antes de a tela redesenhar, geram um envio só', async () => {
    renderEditor();
    await user().type(title(), 'A');
    const button = saveButton();
    act(() => {
      button.click();
      button.click();
    });
    expect(calls).toHaveLength(1);
  });
});

describe('acessibilidade', () => {
  it.each(['claro', 'escuro'])('axe sem violações, tema %s', async (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'escuro');
    const { container } = renderEditor();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    const { container: edit } = renderEditor({ kind: 'edit', text: savedText() });
    expect(await axeViolations(edit)).toEqual([]);
    document.documentElement.classList.remove('dark');
  });
});
