import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAudio } from '@/domain/audio';
import type { TextDocument } from '@/domain/texts';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { echoSaved, savedText } from './editor-fixtures';
import type { Step } from './editor-model';
import type { SaveTextInput } from './schemas';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(), startAudioUpload: vi.fn(), confirmAudioUpload: vi.fn() }));
vi.mock('./audio-reader', async (importOriginal) => ({ ...(await importOriginal<object>()), readAudio: vi.fn() }));
vi.mock('./audio-transfer', async (importOriginal) => ({ ...(await importOriginal<object>()), putFile: vi.fn() }));
const texts = await import('./texts.server');
const audioServer = await import('./audio.server');
const reader = await import('./audio-reader');
const transfer = await import('./audio-transfer');
const { TextEditor } = await import('./text-editor');

const save = vi.mocked(texts.saveText);
type SaveReply = Awaited<ReturnType<typeof texts.saveText>>;
type ConfirmReply = Awaited<ReturnType<typeof audioServer.confirmAudioUpload>>;
type Held<I, R> = { input: I; reply: (value: R) => void };
let saves: Held<SaveTextInput, SaveReply>[];
let confirms: Held<unknown, ConfirmReply>[];
let serverAudios: TextAudio[];
let rig: Rig;
let A: string;
let FILE: string;
let markingRequests: number;

const PEAKS = new Array(1000).fill(40);
const WORDS = ['Um.', 'Dois.', 'Três.', 'Quatro.', 'Cinco.', 'Seis.'];

function audioFor(variantId: string, id = newId()): TextAudio {
  return { id, variantId, fileName: 'a.mp3', sizeBytes: 1_258_291, durationMs: 36_000, peaks: PEAKS };
}

// Seis frases; as `marked` primeiras encostadas de 1,7 em 1,7 s (início da primeira em 0).
function build(marked: number, count = 6): TextDocument {
  return savedText({
    variants: [
      {
        id: A,
        label: 'Sem contrações',
        fullTranslation: '',
        audioFileId: FILE,
        sentences: WORDS.slice(0, count).map((original, index) => ({
          id: newId(),
          original,
          endsParagraph: false,
          translation: '',
          note: '',
          startMs: index < marked ? index * 1700 : null,
          endMs: index < marked ? (index + 1) * 1700 : null,
        })),
      },
    ],
  });
}

function Harness({ source, initial }: { source: TextDocument; initial: Step }) {
  const [step, setStep] = useState<Step>(initial);
  return (
    <TextEditor
      source={{ kind: 'edit', text: source }}
      userTags={[]}
      crumb={<span>Textos</span>}
      step={step}
      onSaved={(_, options) => {
        if (options.next !== null) setStep(options.next);
      }}
      onStepChange={setStep}
      onMarkingChange={(on) => {
        if (on) markingRequests += 1;
      }}
    />
  );
}

function renderEditor(source: TextDocument, initial: Step = 3) {
  A = source.variants[0]?.id ?? A;
  serverAudios = source.variants[0]?.audioFileId === null ? [] : [audioFor(A, FILE)];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['texts', 'audios', source.id], serverAudios);
  vi.mocked(audioServer.getTextAudios).mockImplementation(async () => [...serverAudios]);
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness source={source} initial={initial} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  saves = [];
  confirms = [];
  markingRequests = 0;
  A = newId();
  FILE = newId();
  rig = createRig([audio(A, { title: 'Oliver Grant', durationMs: 36_000 })]);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  vi.mocked(reader.readAudio).mockResolvedValue({ durationMs: 40_000, peaks: PEAKS });
  vi.mocked(audioServer.startAudioUpload).mockResolvedValue({
    status: 'ok',
    audioFileId: newId(),
    upload: { url: 'http://storage.test/a', headers: {}, expiresAt: '2026-12-10T12:00:00.000Z' },
  });
  vi.mocked(transfer.putFile).mockResolvedValue(undefined);
  vi.mocked(audioServer.confirmAudioUpload).mockImplementation(
    ({ data }) => new Promise((resolve) => confirms.push({ input: data, reply: resolve })),
  );
  save.mockImplementation(
    ({ data }) => new Promise((resolve) => saves.push({ input: data as SaveTextInput, reply: resolve })),
  );
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.clearAllMocks();
});

const u = () => userEvent.setup({ applyAccept: false });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const status = () => document.querySelector('footer [role=status]')?.textContent;
const stepButton = (n: 1 | 3) => button(n === 1 ? /^Texto e frases/ : /^Áudio/);
const row = (original: string) => screen.getByRole('button', { name: new RegExp(original) });

async function replaceAudio() {
  const input = screen.getByLabelText('Arquivo de áudio') as HTMLInputElement;
  const file = new File(['x'], 'novo.mp3', { type: 'audio/mpeg' });
  Object.defineProperty(file, 'size', { value: 1_000_000 });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(confirms).toHaveLength(1));
}

describe('C-20: o passo 3 com a marcação', () => {
  it('nada marcado: "Marcar frases", a contagem, a dica e o Concluir de contorno mas ligado', async () => {
    renderEditor(build(0));
    expect(button('Marcar frases')).toBeTruthy();
    expect(screen.getByText('0/6 frases marcadas')).toBeTruthy();
    expect(screen.getByText('O áudio toca e você marca o fim de cada frase com a barra de espaço.')).toBeTruthy();
    expect(screen.getAllByText('sem tempo')).toHaveLength(6);
    const finish = button('Concluir') as HTMLButtonElement;
    expect(finish.disabled).toBe(false);
    expect(finish.className).not.toContain('bg-primary');
    expect(stepButton(3).textContent).toContain('0/6 marcadas');
    expect(stepButton(3).textContent).toContain('Áudio e marcação');
  });

  it('"Marcar frases" pede o modo de marcação', async () => {
    renderEditor(build(0));
    await u().click(button('Marcar frases'));
    expect(markingRequests).toBe(1);
  });

  it('pela metade: "Continuar da frase 5", os tempos em décimos e o aviso de ajuste', async () => {
    renderEditor(build(4));
    expect(button('Continuar da frase 5')).toBeTruthy();
    expect(screen.getByText('4/6 frases marcadas')).toBeTruthy();
    expect(
      screen.getByText('Abra uma frase marcada para ajustar os tempos. A marcação é salva pelo botão Salvar.'),
    ).toBeTruthy();
    expect(within(row('Dois\\.')).getByText('0:01.7 – 0:03.4')).toBeTruthy();
    expect(screen.getAllByText('sem tempo')).toHaveLength(2);
    expect(button('Concluir').className).not.toContain('bg-primary');
  });

  it('buraco no meio: continua da primeira frase sem tempo', async () => {
    const doc = build(6);
    const sentences = doc.variants[0]?.sentences ?? [];
    for (const index of [2, 3]) {
      const item = sentences[index];
      if (item) Object.assign(item, { startMs: null, endMs: null });
    }
    renderEditor(doc);
    expect(button('Continuar da frase 3')).toBeTruthy();
  });

  it('tudo marcado: "Recomeçar" e o Concluir vira a ação principal', async () => {
    renderEditor(build(6));
    expect(button('Recomeçar')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Marcar frases' })).toBeNull();
    expect(button('Concluir').className).toContain('bg-primary');
    expect(stepButton(3).textContent).toContain('6/6 marcadas');
  });

  it('Recomeçar pergunta, apaga as marcações da variante, suja o texto e leva o foco a "Marcar frases"', async () => {
    const user = u();
    renderEditor(build(6));
    await user.click(button('Recomeçar'));
    expect(screen.getByText('As marcações de 6 frases desta variante serão apagadas.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('6/6 frases marcadas')).toBeTruthy();
    await user.click(button('Recomeçar'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Recomeçar' }));
    expect(screen.getByText('0/6 frases marcadas')).toBeTruthy();
    expect(status()).toBe('Mudanças não salvas');
    await waitFor(() => expect(document.activeElement?.id).toBe('mark-enter'));
  });

  it('variante com áudio e sem frases: manda para o passo 1', async () => {
    renderEditor(build(0, 0));
    expect(screen.getByText('Divida o texto em frases no passo 1 para marcar.')).toBeTruthy();
    await u().click(button('Ir para o passo 1'));
    expect(stepButton(1).getAttribute('aria-current')).toBe('step');
  });

  it('trocando o áudio: o botão fica desligado até o envio terminar', async () => {
    renderEditor(build(4));
    await replaceAudio();
    const enter = button('Continuar da frase 5') as HTMLButtonElement;
    expect(enter.disabled).toBe(true);
    expect(screen.getByText('Espere o envio terminar para marcar.')).toBeTruthy();
  });

  it('sem áudio, não há bloco de marcação', async () => {
    const doc = build(0);
    const variant = doc.variants[0];
    if (variant) variant.audioFileId = null;
    renderEditor(doc);
    expect(screen.queryByRole('heading', { name: 'Marcação' })).toBeNull();
  });

  it('a aba da variante mostra as frases marcadas', async () => {
    const doc = build(4);
    doc.variants.push({ id: newId(), label: 'Com contrações', fullTranslation: '', audioFileId: null, sentences: [] });
    renderEditor(doc);
    expect(screen.getByRole('button', { name: /^Sem contrações/ }).textContent).toContain('4/6');
    expect(screen.getByRole('button', { name: /^Com contrações/ }).textContent).toContain('sem áudio');
  });
});

describe('C-18: ajuste fino na lista', () => {
  it('o início só aparece na primeira frase ou depois de um espaço; o fim empurra o início da seguinte', async () => {
    const user = u();
    renderEditor(build(4));
    await user.click(row('Um\\.'));
    expect(screen.getByRole('button', { name: 'Início: mais 0,1 segundo' })).toBeTruthy();
    await user.click(row('Dois\\.'));
    expect(screen.queryByRole('button', { name: 'Início: mais 0,1 segundo' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fim: mais 0,1 segundo' }));
    expect(within(row('Dois\\.')).getByText('0:01.7 – 0:03.5')).toBeTruthy();
    expect(within(row('Três\\.')).getByText('0:03.5 – 0:05.1')).toBeTruthy();
    expect(status()).toBe('Mudanças não salvas');
    await user.click(screen.getByRole('button', { name: 'Fim: menos 0,1 segundo' }));
    expect(within(row('Três\\.')).getByText('0:03.4 – 0:05.1')).toBeTruthy();
  });

  it('o limite do ajuste não muda nada nem suja o texto', async () => {
    const user = u();
    renderEditor(build(4));
    await user.click(row('Um\\.'));
    await user.click(screen.getByRole('button', { name: 'Início: menos 0,1 segundo' }));
    expect(within(row('Um\\.')).getByText('0:00.0 – 0:01.7')).toBeTruthy();
    expect(status()).toBe('Salvo');
  });

  it('"Ouvir trecho" toca só aquele trecho e volta', async () => {
    const user = u();
    renderEditor(build(4));
    await user.click(row('Dois\\.'));
    await act(async () => {
      await user.click(button('Ouvir trecho'));
      await settle();
      rig.element.loaded();
      await settle();
    });
    expect(getPlayer()?.getSnapshot()).toMatchObject({ clip: true, variantId: A });
    expect(rig.element.currentTime).toBeCloseTo(1.7);
  });
});

describe('trocar o áudio', () => {
  it('com marcação, pergunta antes de abrir o arquivo; Cancelar não abre', async () => {
    const user = u();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderEditor(build(4));
    await user.click(button('Trocar'));
    expect(
      screen.getByText('As marcações de 4 frases são deste áudio e somem quando o novo terminar de enviar.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(click).not.toHaveBeenCalled();
    await user.click(button('Trocar'));
    await user.click(screen.getByRole('button', { name: 'Escolher arquivo' }));
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('sem marcação, abre o arquivo direto', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderEditor(build(0));
    await u().click(button('Trocar'));
    expect(screen.queryByText('Trocar o áudio?')).toBeNull();
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('confirmado o novo, os tempos locais somem, o áudio de origem muda e o texto não fica sujo', async () => {
    renderEditor(build(4));
    await replaceAudio();
    const next = audioFor(A);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: next } as ConfirmReply));
    expect(await screen.findByText('0/6 frases marcadas')).toBeTruthy();
    expect(status()).toBe('Salvo');
    expect(screen.queryByText(/outra aba/)).toBeNull();
    await u().click(button('Salvar'));
    await act(async () => undefined);
    // Não há o que salvar (nada sujo), mas o próximo Salvar leva o áudio novo: força uma mudança.
    expect(saves).toHaveLength(1);
    const variant = saves[0]?.input.variants[0];
    expect(variant?.audioFileId).toBe(next.id);
    expect(variant?.sentences.every((item) => item.startMs === null && item.endMs === null)).toBe(true);
  });

  it('falha ou cancelamento mantêm as marcações', async () => {
    renderEditor(build(4));
    await replaceAudio();
    await u().click(button('Cancelar'));
    expect(screen.getByText('4/6 frases marcadas')).toBeTruthy();
  });

  it('a troca confirmada enquanto um Salvar está no ar não volta ao áudio antigo com a resposta dele', async () => {
    const user = u();
    renderEditor(build(4));
    await user.click(stepButton(1));
    await user.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await user.click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(1));
    await user.click(stepButton(3));
    await replaceAudio();
    const next = audioFor(A);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: next } as ConfirmReply));
    const first = saves[0];
    if (first === undefined) throw new Error('sem envio');
    await act(async () => first.reply({ status: 'saved', text: echoSaved(first.input), timingsDiscarded: [] }));
    await user.type(screen.getByRole('textbox', { name: 'Título' }), '?').catch(() => undefined);
    await user.click(stepButton(1));
    await user.type(screen.getByRole('textbox', { name: 'Título' }), '?');
    await user.click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1]?.input.variants[0]?.audioFileId).toBe(next.id);
  });
});

describe('avisos', () => {
  async function savedWithDiscard() {
    const user = u();
    renderEditor(build(4));
    await user.click(stepButton(1));
    await user.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await user.click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(1));
    const pending = saves[0];
    if (pending === undefined) throw new Error('sem envio');
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [A] }));
    return user;
  }

  it('áudio trocado em outra aba: o texto é salvo, as marcações saem e o aviso aparece só então', async () => {
    const user = await savedWithDiscard();
    const alert = await screen.findByText('O áudio desta variante foi trocado em outra aba.');
    expect(alert).toBeTruthy();
    expect(
      screen.getByText('O texto foi salvo, mas as marcações eram do áudio antigo e foram descartadas.'),
    ).toBeTruthy();
    await user.click(stepButton(3));
    expect(screen.getByText('0/6 frases marcadas')).toBeTruthy();
    await user.click(button('Entendi'));
    expect(screen.queryByText('O áudio desta variante foi trocado em outra aba.')).toBeNull();
    await waitFor(() => expect(document.activeElement?.id).toBe('wizard-step-3'));
  });

  it('o aviso de outra aba não aparece num Salvar normal', async () => {
    renderEditor(build(4), 1);
    await u().type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await u().click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(1));
    const pending = saves[0];
    if (pending === undefined) throw new Error('sem envio');
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    expect(screen.queryByText(/trocado em outra aba/)).toBeNull();
  });

  it('conflito cita as marcações', async () => {
    const user = u();
    renderEditor(build(4), 1);
    await user.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await user.click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(1));
    await act(async () => saves[0]?.reply({ status: 'conflict', currentRevision: 9 }));
    expect(await screen.findByText(/inclusive traduções, notas e marcações\./)).toBeTruthy();
  });

  it('"Dividir de novo" conta as frases com marcação e a cópia diz que a marcação não vai', async () => {
    const user = u();
    renderEditor(build(4), 1);
    await user.click(button('Editar texto completo'));
    await user.click(button('Dividir de novo'));
    expect(
      screen.getByText(
        'As frases serão refeitas, e as traduções, notas e marcações de 4 frases serão perdidas. A tradução completa continua.',
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(button('Nova variante'));
    expect(screen.getByText('O áudio e a marcação não são copiados.')).toBeTruthy();
  });
});
