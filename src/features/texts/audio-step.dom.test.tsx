import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAudio } from '@/domain/audio';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource, Step } from './editor-model';
import type { SaveTextInput } from './schemas';

// Borda: a rede.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn() }));
const server = await import('./texts.server');
const audioServer = await import('./audio.server');
const { TextEditor } = await import('./text-editor');
const send = vi.mocked(server.saveText);
const listAudios = vi.mocked(audioServer.getTextAudios);

type Reply =
  | { status: 'saved'; text: TextDocument; timingsDiscarded: string[] }
  | { status: 'conflict'; currentRevision: number };
type Call = { input: SaveTextInput; reply: (reply?: Reply) => void; fail: () => void };
let calls: Call[];
let finished: number;

function stubSend() {
  send.mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        const input = data as SaveTextInput;
        calls.push({
          input,
          reply: (reply) => resolve(reply ?? { status: 'saved', text: echoSaved(input), timingsDiscarded: [] }),
          fail: () => reject(new Error('rede')),
        });
      }),
  );
}

function Harness({ source, initial }: { source: EditorSource; initial: Step }) {
  const [step, setStep] = useState<Step>(initial);
  return (
    <TextEditor
      source={source}
      userTags={[]}
      crumb={<span>Textos</span>}
      step={step}
      onSaved={(_, options) => {
        if (options.next !== null) setStep(options.next);
      }}
      onFinish={() => {
        finished += 1;
      }}
      onStepChange={setStep}
    />
  );
}

function renderEditor(source: EditorSource, initial: Step = 1) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness source={source} initial={initial} />
    </QueryClientProvider>,
  );
}

const edit = (text: TextDocument): EditorSource => ({ kind: 'edit', text });
const NEW_SOURCE: EditorSource = { kind: 'new', id: newId(), language: 'en', translationLanguage: 'pt-BR' };
const user = () => userEvent.setup();
const title = () => screen.getByRole('textbox', { name: 'Título' });
const stepButton = (n: 1 | 2 | 3) =>
  screen.getByRole('button', { name: n === 1 ? /^Texto e frases/ : n === 2 ? /^Traduções e notas/ : /^Áudio/ });
const onStep = (n: 1 | 2 | 3) => stepButton(n).getAttribute('aria-current') === 'step';
const save = () => screen.getByRole('button', { name: 'Salvar' });
const status = () => document.querySelector('footer [role=status]')?.textContent;

function audioOf(text: TextDocument, index = 0): TextAudio {
  const variant = text.variants[index];
  return {
    id: newId(),
    variantId: variant?.id ?? '',
    fileName: 'a.mp3',
    sizeBytes: 1000,
    durationMs: 36_000,
    peaks: new Array(1000).fill(10),
  };
}

beforeEach(() => {
  calls = [];
  finished = 0;
  stubSend();
  listAudios.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-12: "Próximo: áudio" e "Concluir"', () => {
  it('"Próximo: áudio" sem mudanças só avança, sem salvar', async () => {
    const u = user();
    renderEditor(edit(savedText()), 2);
    await u.click(screen.getByRole('button', { name: /Próximo: áudio/ }));
    expect(calls).toHaveLength(0);
    expect(onStep(3)).toBe(true);
  });

  it('"Próximo: áudio" salva e só avança depois que gravou', async () => {
    const u = user();
    renderEditor(edit(savedText()), 1);
    await u.type(title(), '!');
    await u.click(stepButton(2));
    await u.click(screen.getByRole('button', { name: /Próximo: áudio/ }));
    expect(calls).toHaveLength(1);
    expect(onStep(3)).toBe(false);
    calls[0]?.reply();
    await waitFor(() => expect(onStep(3)).toBe(true));
  });

  it('"Próximo: áudio" com falha ou conflito não avança', async () => {
    const u = user();
    renderEditor(edit(savedText()), 2);
    // Estado sujo no passo 1 para forçar o salvar: volta ao passo 1, digita, vai ao 2.
    await u.click(stepButton(1));
    await u.type(title(), '!');
    await u.click(stepButton(2));
    await u.click(screen.getByRole('button', { name: /Próximo: áudio/ }));
    calls[0]?.fail();
    await waitFor(() => expect(status()).toBe('Não foi possível salvar'));
    expect(onStep(3)).toBe(false);
    await u.click(screen.getByRole('button', { name: /Próximo: áudio/ }));
    calls[1]?.reply({ status: 'conflict', currentRevision: 9 });
    expect((await screen.findByRole('alert')).textContent).toContain('Este texto foi salvo em outra aba.');
    expect(onStep(3)).toBe(false);
  });

  it('"Concluir" sem mudanças volta à lista sem salvar', async () => {
    const u = user();
    renderEditor(edit(savedText()), 3);
    await u.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(calls).toHaveLength(0);
    expect(finished).toBe(1);
  });

  it('"Concluir" com mudanças salva e só volta depois que gravou', async () => {
    const u = user();
    renderEditor(edit(savedText()), 1);
    await u.type(title(), '!');
    await u.click(stepButton(3));
    await u.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(calls).toHaveLength(1);
    expect(finished).toBe(0);
    calls[0]?.reply();
    await waitFor(() => expect(finished).toBe(1));
  });

  it('"Concluir" com falha ou conflito fica na tela', async () => {
    const u = user();
    renderEditor(edit(savedText()), 1);
    await u.type(title(), '!');
    await u.click(stepButton(3));
    await u.click(screen.getByRole('button', { name: 'Concluir' }));
    calls[0]?.fail();
    await waitFor(() => expect(status()).toBe('Não foi possível salvar'));
    await u.click(screen.getByRole('button', { name: 'Concluir' }));
    calls[1]?.reply({ status: 'conflict', currentRevision: 9 });
    await screen.findByRole('alert');
    expect(finished).toBe(0);
    expect(onStep(3)).toBe(true);
  });

  it('se a pessoa digita enquanto "Concluir" grava, não volta e o que digitou fica', async () => {
    const u = user();
    renderEditor(edit(savedText()), 1);
    await u.type(title(), '!');
    await u.click(stepButton(3));
    await u.click(screen.getByRole('button', { name: 'Concluir' }));
    await u.click(stepButton(1));
    await u.type(title(), '?');
    calls[0]?.reply();
    await waitFor(() => expect(status()).toBe('Mudanças não salvas'));
    expect(finished).toBe(0);
  });

  it('variante nova mostra o aviso e, depois do Salvar, deixa de mostrá-lo', async () => {
    const u = user();
    const text = savedText();
    renderEditor(edit(text), 1);
    await u.click(screen.getByRole('button', { name: 'Nova variante' }));
    await u.type(screen.getByRole('textbox', { name: 'Nome da variante atual' }), 'A');
    await u.type(screen.getByRole('textbox', { name: 'Nome da nova variante' }), 'B');
    await u.click(screen.getByRole('button', { name: 'Criar variante' }));
    await u.click(stepButton(3));
    expect(screen.getByText('Esta variante ainda não foi salva')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^B\s*nova/ })).toBeTruthy();
    await u.click(save());
    calls[0]?.reply();
    await waitFor(() => expect(screen.queryByText('Esta variante ainda não foi salva')).toBeNull());
  });
});

describe('C-13: o passo 3 e a barra', () => {
  it('o passo 3 fica desligado até o primeiro Salvar', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    expect((stepButton(3) as HTMLButtonElement).disabled).toBe(true);
    expect(stepButton(3).textContent).toContain('salve antes');
    await u.type(title(), 'Novo');
    await u.click(save());
    calls[0]?.reply();
    await waitFor(() => expect((stepButton(3) as HTMLButtonElement).disabled).toBe(false));
  });

  it('pedir o passo 3 de um texto novo (histórico) cai no passo 1', () => {
    renderEditor(NEW_SOURCE, 3);
    expect(onStep(1)).toBe(true);
  });

  it('abre direto no passo 3 de um texto salvo', () => {
    renderEditor(edit(savedText()), 3);
    expect(onStep(3)).toBe(true);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Oliver Grant');
  });

  it('a barra diz "sem áudio", as marcadas e "n/m enviados" conforme os áudios', async () => {
    const one = savedText();
    listAudios.mockResolvedValue([audioOf(one)]);
    renderEditor(edit(one), 1);
    await waitFor(() => expect(stepButton(3).textContent).toContain('0/2 marcadas'));
    cleanup();

    const first = newId();
    const two = savedText({
      variants: [
        { id: first, label: 'A', audioFileId: null, fullTranslation: '', sentences: [] },
        { id: newId(), label: 'B', audioFileId: null, fullTranslation: '', sentences: [] },
      ],
    });
    listAudios.mockResolvedValue([{ ...audioOf(two), variantId: first }]);
    renderEditor(edit(two), 1);
    await waitFor(() => expect(stepButton(3).textContent).toContain('1/2 enviados'));
  });

  it('sem áudio a barra diz "sem áudio"', async () => {
    renderEditor(edit(savedText()), 1);
    await waitFor(() => expect(listAudios).toHaveBeenCalled());
    expect(stepButton(3).textContent).toContain('sem áudio');
  });
});
