import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAudio } from '@/domain/audio';
import type { TextDocument } from '@/domain/texts';
import { configurePlayer, getPlayer, getPlayer as player, resetPlayer } from '@/shared/audio/player';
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
let replaced: number;
let queryClient: QueryClient;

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

// Pede ou tira o modo de marcar de fora, como a URL faz ao mudar.
let setMarkingFromUrl: (on: boolean) => void = () => undefined;

function Harness({ source, initial, startMarking }: { source: TextDocument; initial: Step; startMarking: boolean }) {
  const [step, setStep] = useState<Step>(initial);
  const [marking, setMarking] = useState(startMarking);
  setMarkingFromUrl = setMarking;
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
      marking={marking}
      onMarkingChange={(on, options) => {
        if (on) markingRequests += 1;
        else if (options?.replace === true) replaced += 1;
        setMarking(on);
      }}
    />
  );
}

// `audiosQuery`: no cache (o normal), sem cache e falhando, ou sem cache e demorando até `answerAudios`.
let answerAudios: () => void = () => undefined;
function renderEditor(
  source: TextDocument,
  initial: Step = 3,
  startMarking = false,
  audiosQuery: 'cached' | 'failing' | 'slow' = 'cached',
) {
  A = source.variants[0]?.id ?? A;
  serverAudios = source.variants[0]?.audioFileId === null ? [] : [audioFor(A, FILE)];
  // Os áudios têm a própria regra de nova tentativa (menos o 401): sem a espera entre elas, "falhou de vez" chega logo.
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  if (audiosQuery === 'cached') queryClient.setQueryData(['texts', 'audios', source.id], serverAudios);
  vi.mocked(audioServer.getTextAudios).mockImplementation(async () => {
    if (audiosQuery === 'failing') throw new Error('rede');
    if (audiosQuery === 'slow') await new Promise<void>((resolve) => (answerAudios = resolve));
    return [...serverAudios];
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness source={source} initial={initial} startMarking={startMarking} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  saves = [];
  confirms = [];
  markingRequests = 0;
  replaced = 0;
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
    expect(screen.getByText('“Sugerir tempos” usa as pausas do áudio. Você confere antes de salvar.')).toBeTruthy();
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

describe('C-20: a lista se atualiza depois de salvar a marcação', () => {
  it('Salvar com marcas novas deixa a lista e as buscas invalidadas, só depois da resposta', async () => {
    const user = u();
    renderEditor(build(2));
    queryClient.setQueryData(['texts', 'list'], []);
    queryClient.setQueryData(['texts', 'search', 'oliver'], []);
    await user.click(row('Dois\\.'));
    await user.click(button('Fim: mais 0,1 segundo'));
    expect(status()).toBe('Mudanças não salvas');
    await user.click(button('Salvar'));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(queryClient.getQueryState(['texts', 'list'])?.isInvalidated).toBe(false);
    const pending = saves[0];
    if (pending === undefined) throw new Error('sem envio');
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    expect(queryClient.getQueryState(['texts', 'list'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['texts', 'search', 'oliver'])?.isInvalidated).toBe(true);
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

// ---- A tela de marcar ----

// O passo 3 comum fica no DOM, escondido: só vale o que está fora do que tem `hidden`.
const shown = (text: string) => {
  const found = screen.getAllByText(text).filter((element) => element.closest('[hidden]') === null);
  if (found.length !== 1) throw new Error(`"${text}" apareceu ${found.length} vezes`);
  return found[0];
};
const main = () => document.getElementById('mark-main') as HTMLButtonElement;

async function openMarking(source = build(0)) {
  const user = u();
  rig.element.durationSeconds = 36;
  renderEditor(source);
  await user.click(button(/^(Marcar frases|Continuar da frase)/));
  await act(async () => {
    await settle();
    rig.element.loaded();
    await settle();
  });
  return user;
}

const pressSpace = async (target: Element | Window = window, init: KeyboardEventInit = {}) => {
  await act(async () => {
    fireEvent.keyDown(target, { code: 'Space', key: ' ', ...init });
    await settle();
    rig.element.startPlayback();
    await settle();
  });
};

// Aperta o botão como o dedo: o instante vale quando ele desce.
const pointerDown = async (at: number) => {
  rig.element.currentTime = at;
  await act(async () => {
    fireEvent.pointerDown(main(), { button: 0, pointerType: 'mouse' });
    await settle();
  });
};
const pointerDownOnly = () =>
  act(async () => {
    fireEvent.pointerDown(main(), { button: 0, pointerType: 'mouse' });
    await settle();
  });
const rowTime = (original: string) => within(row(original)).queryByText(/\d:\d\d\.\d – /)?.textContent ?? null;

describe('C-11, C-13: marcando no computador', () => {
  it('abre pausada com o foco no botão principal, a 0,75×, e esconde o resto da tela', async () => {
    await openMarking();
    expect(screen.getByRole('button', { name: 'Voltar ao passo 3' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(main()));
    expect(main().textContent).toContain('Começar');
    expect(player()?.getSnapshot()).toMatchObject({ session: true, rate: 0.75, status: 'paused' });
    expect(screen.getByRole('button', { name: '0,75×' }).getAttribute('aria-pressed')).toBe('true');
    // O passo 3 comum fica escondido: não há duas barras de passos na árvore de acessibilidade.
    expect(screen.queryByRole('button', { name: /^Texto e frases/ })).toBeNull();
  });

  it('o instante vale quando o botão desce, não quando solta, e o clique que vem depois não marca de novo', async () => {
    await openMarking();
    await pressSpace();
    expect(main().textContent).toContain('Fim da frase 1');
    rig.element.currentTime = 5;
    await act(async () => {
      fireEvent.pointerDown(main(), { button: 0, pointerType: 'mouse' });
      await settle();
    });
    // O dedo ainda está no botão e o áudio segue: o clique que vem ao soltar já lê outra posição.
    rig.element.currentTime = 9;
    await act(async () => {
      fireEvent.pointerUp(main(), { pointerType: 'mouse' });
      fireEvent.click(main(), { detail: 1 });
      await settle();
    });
    expect(shown('1/6 frases marcadas')).toBeTruthy();
    // 5 s menos 150 ms × 0,75 de atraso do dedo.
    expect(rowTime('Um\\.')).toBe('0:00.0 – 0:04.9');
  });

  it('Enter no botão focado (sem ponteiro) marca uma vez', async () => {
    const user = await openMarking();
    await pressSpace();
    rig.element.currentTime = 5;
    main().focus();
    await user.keyboard('{Enter}');
    expect(shown('1/6 frases marcadas')).toBeTruthy();
  });

  it('o espaço com o foco em "Pausar" marca e não aciona o botão', async () => {
    const user = await openMarking();
    await pressSpace();
    const pause = screen.getByRole('button', { name: 'Pausar' });
    pause.focus();
    rig.element.currentTime = 5;
    await user.keyboard(' ');
    expect(shown('1/6 frases marcadas')).toBeTruthy();
    expect(player()?.getSnapshot().status).toBe('playing');
  });

  it('segurar o espaço conta uma vez só', async () => {
    await openMarking();
    await pressSpace();
    rig.element.currentTime = 5;
    await act(async () => {
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      rig.element.currentTime = 9;
      fireEvent.keyDown(window, { code: 'Space', key: ' ', repeat: true });
      rig.element.currentTime = 13;
      fireEvent.keyDown(window, { code: 'Space', key: ' ', repeat: true });
    });
    expect(shown('1/6 frases marcadas')).toBeTruthy();
  });

  it('com um diálogo aberto, espaço e Z não valem; fora de campo de texto e sem Ctrl, valem', async () => {
    const user = await openMarking(build(2));
    await user.click(screen.getByRole('button', { name: 'Recomeçar' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await pressSpace(document.body);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'z' });
    });
    expect(shown('2/6 frases marcadas')).toBeTruthy();
    expect(main().textContent).not.toContain('Fim da frase');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    // Z com Ctrl é de outra coisa (desfazer do navegador).
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    });
    expect(shown('2/6 frases marcadas')).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'z' });
    });
    expect(shown('1/6 frases marcadas')).toBeTruthy();
  });

  it('desfazer volta ao início da frase desfeita; o botão Desfazer fica focável sem marcas', async () => {
    const user = await openMarking();
    await pressSpace();
    rig.element.currentTime = 5;
    await pointerDown(5);
    expect(shown('1/6 frases marcadas')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(shown('0/6 frases marcadas')).toBeTruthy();
    expect(rig.element.currentTime).toBe(0);
    const undo = screen.getByRole('button', { name: 'Desfazer' });
    undo.focus();
    expect(document.activeElement).toBe(undo);
  });

  it('o áudio acaba com duas frases ou mais sem marca: avisa quantas e quantas faltam, e só isso é anunciado', async () => {
    await openMarking(build(2));
    await pressSpace();
    await act(async () => {
      rig.element.finish();
      await settle();
    });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('O áudio acabou e 4 frases ficaram sem marcar.');
    expect(alert.textContent).toContain('Continue da frase 3');
    expect(shown('2/6 frases marcadas')).toBeTruthy();
  });

  it('a última frase fecha sozinha no fim do áudio e o botão vira "Salvar marcações"', async () => {
    await openMarking(build(5));
    await pressSpace();
    await act(async () => {
      rig.element.finish();
      await settle();
    });
    expect(
      await screen.findByText('Todas as frases marcadas. Ouça alguns trechos para conferir e salve.'),
    ).toBeTruthy();
    expect(main().textContent).toContain('Salvar marcações');
    expect(shown('6/6 frases marcadas')).toBeTruthy();
  });

  it('falha ao tocar: as marcas ficam, o botão vira "Tentar de novo" e leva ao início da frase atual', async () => {
    await openMarking(build(2));
    await pressSpace();
    // O motor tenta uma URL nova antes de desistir: a segunda falha é a que a pessoa vê.
    await act(async () => {
      rig.element.fail();
      await settle();
      rig.element.fail();
      await settle();
    });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível tocar o áudio.');
    expect(alert.textContent).toContain('As marcações continuam aqui.');
    expect(shown('2/6 frases marcadas')).toBeTruthy();
    expect(main().textContent).toBe('Tentar de novo');
    await act(async () => {
      main().click();
      await settle();
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rig.element.currentTime).toBeCloseTo(3.4, 1);
    expect(shown('2/6 frases marcadas')).toBeTruthy();
  });

  it('Voltar sai do modo e o foco vai ao botão que abriu a tela', async () => {
    const user = await openMarking();
    await user.click(screen.getByRole('button', { name: 'Voltar ao passo 3' }));
    expect(player()?.getSnapshot().session).toBe(false);
    await waitFor(() => expect(document.activeElement?.id).toBe('mark-enter'));
  });
});

describe('a URL pede o modo de marcar', () => {
  it('com áudio, frases e o que marcar, abre a tela e não troca a URL', async () => {
    rig.element.durationSeconds = 36;
    renderEditor(build(2), 3, true);
    expect(await screen.findByRole('button', { name: 'Voltar ao passo 3' })).toBeTruthy();
    expect(replaced).toBe(0);
    // Abre pausada: recarregar dentro do modo nunca sai tocando.
    expect(player()?.getSnapshot().status).not.toBe('playing');
    expect(main().textContent).toContain('Continuar da frase 3');
  });

  it('com tudo marcado, volta ao passo 3 (a URL é trocada, não empilhada)', async () => {
    renderEditor(build(6), 3, true);
    await waitFor(() => expect(replaced).toBe(1));
    expect(screen.queryByRole('button', { name: 'Voltar ao passo 3' })).toBeNull();
  });

  it('sem áudio, volta ao passo 3', async () => {
    const doc = build(2);
    const variant = doc.variants[0];
    if (variant) variant.audioFileId = null;
    renderEditor(doc, 3, true);
    await waitFor(() => expect(replaced).toBe(1));
  });

  it('sem frases, volta ao passo 3', async () => {
    renderEditor(build(0, 0), 3, true);
    await waitFor(() => expect(replaced).toBe(1));
  });
});

describe('desfazer e recomeçar com o áudio', () => {
  it('desfazer tocando continua tocando, do início daquela frase; pausado, fica pausado', async () => {
    const user = await openMarking(build(2));
    await pressSpace();
    await pointerDown(5);
    expect(shown('3/6 frases marcadas')).toBeTruthy();
    rig.element.currentTime = 7;
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(shown('2/6 frases marcadas')).toBeTruthy();
    expect(player()?.getSnapshot().status).not.toBe('paused');
    expect(rig.element.currentTime).toBeCloseTo(3.4, 1);

    await user.click(screen.getByRole('button', { name: 'Pausar' }));
    await waitFor(() => expect(player()?.getSnapshot().status).toBe('paused'));
    rig.element.currentTime = 9;
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(shown('1/6 frases marcadas')).toBeTruthy();
    expect(player()?.getSnapshot().status).toBe('paused');
    expect(rig.element.currentTime).toBeCloseTo(1.7, 1);
  });

  it('desfazer tocando em outro trecho põe o limite do trecho de volta, não o do anterior', async () => {
    // Buraco 1 (frases 2 e 3) fecha e a pessoa segue para o buraco 2; desfazer até o buraco 1 limita o áudio na frase 4.
    const doc = build(0);
    const sentences = doc.variants[0]?.sentences ?? [];
    for (const [index, [start, end]] of [[0, 1700], [], [], [5100, 6800]].entries()) {
      const item = sentences[index];
      if (item && start !== undefined && end !== undefined) Object.assign(item, { startMs: start, endMs: end });
    }
    const user = await openMarking(doc);
    await pressSpace();
    await pointerDown(2.5);
    await pointerDown(4);
    await waitFor(() => expect(player()?.getSnapshot().status).toBe('paused'));
    await user.click(main());
    await act(async () => {
      await settle();
      rig.element.startPlayback();
      await settle();
    });
    await pointerDown(8);
    const play = vi.spyOn(getPlayer() as NonNullable<ReturnType<typeof getPlayer>>, 'playFrom');
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(play).toHaveBeenLastCalledWith(expect.any(Number), expect.objectContaining({ limitMs: 5100 }));
  });

  it('recomeçar volta o relógio a 0:00.0, apaga tudo e deixa o áudio pausado', async () => {
    const user = await openMarking(build(2));
    await pressSpace();
    rig.element.currentTime = 12;
    await user.click(screen.getByRole('button', { name: 'Recomeçar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Recomeçar' }));
    expect(shown('0/6 frases marcadas')).toBeTruthy();
    expect(rig.element.currentTime).toBe(0);
    expect(player()?.getSnapshot().status).toBe('paused');
    expect(shown('0:00.0')).toBeTruthy();
  });
});

describe('o botão principal', () => {
  it('Enter segurado não repete o clique; o primeiro Enter vale', async () => {
    await openMarking();
    await pressSpace();
    main().focus();
    expect(fireEvent.keyDown(main(), { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(main(), { key: 'Enter', repeat: true })).toBe(false);
  });
});

describe('Salvar marcações (tudo marcado)', () => {
  const phoneScreen = () =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  afterEach(() => vi.unstubAllGlobals());

  async function openFull(phone: boolean) {
    if (phone) phoneScreen();
    const user = await openMarking(build(5));
    await pressSpace();
    await act(async () => {
      rig.element.finish();
      await settle();
    });
    await waitFor(() => expect(main().textContent).toContain('Salvar marcações'));
    return user;
  }
  const inMarking = () => screen.getByRole('button', { name: 'Voltar ao passo 3' });

  it.each([false, true])(
    'falha de rede: continua na marcação, com as marcas e a falha à vista (celular: %s)',
    async (phone) => {
      const user = await openFull(phone);
      save.mockImplementationOnce(() => Promise.reject(new Error('rede')));
      await user.click(main());
      await waitFor(() => expect(screen.getAllByText(/Não foi possível salvar/).length).toBeGreaterThan(0));
      expect(inMarking()).toBeTruthy();
      expect(main().textContent).toContain('Salvar marcações');
      const visible = screen
        .getAllByText(/Não foi possível salvar/)
        .filter((element) => element.closest('[hidden]') === null);
      expect(visible.length).toBeGreaterThan(0);
      if (!phone) expect(shown('6/6 frases marcadas')).toBeTruthy();
    },
  );

  it.each([false, true])(
    'conflito: continua na marcação, com as marcas e o aviso à vista (celular: %s)',
    async (phone) => {
      const user = await openFull(phone);
      await user.click(main());
      await waitFor(() => expect(saves).toHaveLength(1));
      await act(async () => saves[0]?.reply({ status: 'conflict', currentRevision: 9 }));
      const notice = await screen.findAllByText('Este texto foi salvo em outra aba.');
      expect(notice.filter((element) => element.closest('[hidden]') === null)).toHaveLength(1);
      expect(inMarking()).toBeTruthy();
      expect(main().textContent).toContain('Salvar marcações');
      if (!phone) expect(shown('6/6 frases marcadas')).toBeTruthy();
    },
  );

  it('2.1a, C-04: com card a perder o aviso aparece sobre a marcação; confirmado, grava e sai do modo', async () => {
    const user = await openFull(false);
    await user.click(main());
    await waitFor(() => expect(saves).toHaveLength(1));
    const atRisk = [newId()];
    await act(async () => saves[0]?.reply({ status: 'cards-at-risk', sentenceIds: atRisk }));
    const box = await screen.findByRole('alertdialog', { name: 'Salvar e tirar cards?' });
    expect(box.closest('[hidden]')).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(saves).toHaveLength(2));
    const pending = saves[1];
    if (pending === undefined) throw new Error('sem envio');
    expect(pending.input.cardsAcknowledged).toEqual(atRisk);
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Voltar ao passo 3' })).toBeNull());
  });

  it('gravou: sai do modo e volta ao passo 3', async () => {
    const user = await openFull(false);
    await user.click(main());
    await waitFor(() => expect(saves).toHaveLength(1));
    const pending = saves[0];
    if (pending === undefined) throw new Error('sem envio');
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Voltar ao passo 3' })).toBeNull());
  });
});

describe('a URL pede o modo com envio de áudio no meio', () => {
  it('não abre a marcação e volta ao passo 3', async () => {
    renderEditor(build(2), 3, false);
    await replaceAudio();
    act(() => setMarkingFromUrl(true));
    await waitFor(() => expect(replaced).toBe(1));
    expect(screen.queryByRole('button', { name: 'Voltar ao passo 3' })).toBeNull();
  });
});

describe('o título da tela de marcar no celular', () => {
  afterEach(() => vi.unstubAllGlobals());
  const onPhone = () =>
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

  it('com rótulo na variante: "Marcação · rótulo"', async () => {
    onPhone();
    await openMarking(build(2));
    expect(screen.getByText('Marcação · Sem contrações')).toBeTruthy();
  });

  it('sem rótulo: só "Marcação", sem separador sobrando', async () => {
    onPhone();
    const doc = build(2);
    const variant = doc.variants[0];
    if (variant) variant.label = '';
    await openMarking(doc);
    expect(shown('Marcação')?.tagName).toBe('SMALL');
  });
});

describe('a URL pede o modo e a consulta de áudios não responde direito', () => {
  it('consulta que falhou: não abre, troca a URL e o passo 3 fica à vista (nunca tela vazia)', async () => {
    renderEditor(build(2), 3, true, 'failing');
    await waitFor(() => expect(replaced).toBe(1));
    expect(screen.queryByRole('button', { name: 'Voltar ao passo 3' })).toBeNull();
    expect(stepButton(3).closest('[hidden]')).toBeNull();
  });

  it('consulta demorando: o passo 3 fica à vista enquanto espera; ao responder, a marcação abre', async () => {
    rig.element.durationSeconds = 36;
    renderEditor(build(2), 3, true, 'slow');
    await waitFor(() => expect(audioServer.getTextAudios).toHaveBeenCalled());
    expect(stepButton(3).closest('[hidden]')).toBeNull();
    expect(replaced).toBe(0);
    await act(async () => answerAudios());
    expect(await screen.findByRole('button', { name: 'Voltar ao passo 3' })).toBeTruthy();
    expect(replaced).toBe(0);
  });
});

describe('o ponteiro no botão principal (regras do clique que sobra)', () => {
  async function openFull() {
    const user = await openMarking(build(5));
    await pressSpace();
    return user;
  }
  const click = (detail: number) =>
    act(async () => {
      fireEvent.click(main(), { detail });
      await settle();
    });

  it('Começar e Continuar valem no clique, não na descida', async () => {
    await openMarking(build(2));
    await pointerDownOnly();
    expect(main().textContent).toContain('Continuar da frase 3');
    expect(player()?.getSnapshot().status).toBe('paused');
    await click(1);
    expect(main().textContent).toContain('Fim da frase 3');
  });

  it('Salvar marcações não salva na descida; salva no clique', async () => {
    await openFull();
    await pointerDown(20);
    expect(main().textContent).toContain('Salvar marcações');
    await act(async () => {
      fireEvent.pointerUp(main(), { pointerType: 'mouse' });
    });
    // O clique que sobra do toque que marcou a última frase não salva.
    await click(1);
    expect(saves).toHaveLength(0);
    // Descida em "Salvar marcações" não salva; o clique de propósito salva.
    await pointerDownOnly();
    expect(saves).toHaveLength(0);
    await click(1);
    await waitFor(() => expect(saves).toHaveLength(1));
  });

  it('soltar fora do botão (sem clique) não engole o clique seguinte em "Salvar marcações"', async () => {
    await openFull();
    await pointerDown(20);
    // O dedo (ou o mouse) sai do botão antes de soltar: não há clique.
    await act(async () => {
      fireEvent.pointerUp(document.body, { pointerType: 'mouse' });
    });
    await pointerDownOnly();
    await click(1);
    await waitFor(() => expect(saves).toHaveLength(1));
  });

  it('clique sem ponteiro (leitor de tela) depois de uma descida sem clique vale', async () => {
    await openFull();
    await pointerDown(20);
    await click(0);
    await waitFor(() => expect(saves).toHaveLength(1));
  });
});
