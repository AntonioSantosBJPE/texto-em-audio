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
import { textKeys } from './queries';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(), startAudioUpload: vi.fn(), confirmAudioUpload: vi.fn() }));
vi.mock('./audio-reader', async (importOriginal) => ({ ...(await importOriginal<object>()), readAudio: vi.fn() }));
const runs: Promise<unknown>[] = [];
vi.mock('./suggest-run', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./suggest-run')>();
  return {
    ...actual,
    runSuggestion: (input: Parameters<typeof actual.runSuggestion>[0]) => {
      const run = actual.runSuggestion(input);
      runs.push(run);
      return run;
    },
  };
});
vi.mock('./audio-transfer', async (importOriginal) => ({ ...(await importOriginal<object>()), putFile: vi.fn() }));
const audioServer = await import('./audio.server');
const reader = await import('./audio-reader');
const transfer = await import('./audio-transfer');
const texts = await import('./texts.server');
const { TextEditor } = await import('./text-editor');

// Fala em blocos (s): as pausas entre eles são as divisas certas. Com a antecipação da regra: 1,72, 4,12 e 6,22 s.
const BLOCKS = [
  [0, 1.2],
  [1.8, 3.6],
  [4.2, 5.7],
  [6.3, 8.3],
] as const;
const DURATION_MS = 8300;
// Letras proporcionais aos blocos (12, 18, 15, 20).
const SENTENCES = ['Aaaaaa aaaaaa.', 'Bbbbbbbbb bbbbbbbbb.', 'Ccccccc cccccccc.', 'Dddddddddd dddddddddd.'];
const ALL = ['0:00.0 – 0:01.7', '0:01.7 – 0:04.1', '0:04.1 – 0:06.2', '0:06.2 – 0:08.3'];

let blocks: readonly (readonly [number, number])[];
function speech(): Float32Array {
  const samples = new Float32Array(DURATION_MS * 8);
  for (const [from, to] of blocks) {
    for (let at = from * 8000; at < to * 8000; at += 1) samples[at] = Math.sin(at / 3) * 0.5;
  }
  return samples;
}

let unreadable: boolean;
class FakeContext {
  async decodeAudioData() {
    if (unreadable) throw new Error('corrompido');
    const samples = speech();
    return {
      duration: DURATION_MS / 1000,
      length: samples.length,
      numberOfChannels: 1,
      getChannelData: () => samples,
    };
  }
}

type Download = { url: string; init: RequestInit; reply: (response: Response) => void; fail: () => void };
let downloads: Download[];
let rig: Rig;
let A: string;
let FILE: string;
let queryClient: QueryClient;
let setMarking: (on: boolean) => void;

const audioFor = (variantId: string, id = newId()): TextAudio => ({
  id,
  variantId,
  fileName: 'a.mp3',
  sizeBytes: 1000,
  durationMs: DURATION_MS,
  peaks: new Array(1000).fill(40),
});

// `marks`: o tempo de cada frase em ms, ou `null` (sem tempo).
function build(marks: readonly (readonly [number, number] | null)[] = [null, null, null, null]): TextDocument {
  return savedText({
    variants: ['Sem contrações', 'Com contrações'].map((label, variant) => ({
      id: variant === 0 ? A : newId(),
      label,
      fullTranslation: '',
      audioFileId: variant === 0 ? FILE : null,
      sentences: SENTENCES.map((original, index) => {
        const mark = variant === 0 ? marks[index] : null;
        return {
          id: newId(),
          original,
          endsParagraph: false,
          translation: '',
          note: '',
          startMs: mark?.[0] ?? null,
          endMs: mark?.[1] ?? null,
        };
      }),
    })),
  });
}

function Harness({ source }: { source: TextDocument }) {
  const [step, setStep] = useState<Step>(3);
  const [marking, set] = useState(false);
  setMarking = set;
  return (
    <TextEditor
      source={{ kind: 'edit', text: source }}
      userTags={[]}
      crumb={<span>Textos</span>}
      step={step}
      onStepChange={setStep}
      marking={marking}
      onMarkingChange={set}
    />
  );
}

// `second`: o áudio da segunda variante, para os testes que precisam do botão nas duas.
function renderEditor(source: TextDocument = build(), second?: TextAudio) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, staleTime: Infinity } } });
  queryClient.setQueryData(textKeys.audios(source.id), [audioFor(A, FILE), ...(second === undefined ? [] : [second])]);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <Harness source={source} />
    </QueryClientProvider>,
  );
  // O player da tela já pediu a URL dele: os testes contam só os pedidos da sugestão.
  rig.fetchPlayable.mockClear();
  return { ...view, source };
}

beforeEach(() => {
  A = newId();
  FILE = newId();
  unreadable = false;
  blocks = BLOCKS;
  downloads = [];
  runs.length = 0;
  vi.stubGlobal('OfflineAudioContext', FakeContext);
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (url: string, init: RequestInit) =>
        new Promise<Response>((reply, reject) => {
          downloads.push({ url, init, reply, fail: () => reject(new TypeError('sem rede')) });
          init.signal?.addEventListener('abort', () => reject(new DOMException('abortado', 'AbortError')));
        }),
    ),
  );
  rig = createRig([audio(A, { audioFileId: FILE, durationMs: DURATION_MS })]);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  vi.mocked(texts.saveText).mockImplementation(async ({ data }) => ({
    status: 'saved',
    text: echoSaved(data),
    timingsDiscarded: [],
  }));
  vi.mocked(audioServer.getTextAudios).mockImplementation(async () => [audioFor(A, FILE)]);
  vi.mocked(reader.readAudio).mockResolvedValue({ durationMs: DURATION_MS, peaks: new Array(1000).fill(40) });
  vi.mocked(audioServer.startAudioUpload).mockResolvedValue({
    status: 'ok',
    audioFileId: newId(),
    upload: { url: 'http://storage.test/a', headers: {}, expiresAt: '2026-12-10T12:00:00.000Z' },
  });
  vi.mocked(transfer.putFile).mockImplementation(() => new Promise<void>(() => undefined));
});

afterEach(() => {
  cleanup();
  resetPlayer();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const suggestButton = () => button(/Sugerir tempos|Calculando/);
const row = (index: number) => screen.getByText(SENTENCES[index] ?? '').closest('li') as HTMLElement;
const times = () =>
  SENTENCES.map((_, index) => /\d:\d\d\.\d – \d:\d\d\.\d|sem tempo/.exec(row(index).textContent)?.[0]);
const EMPTY = ['sem tempo', 'sem tempo', 'sem tempo', 'sem tempo'];
const footer = () => screen.getAllByRole('status').at(-1)?.textContent;
const body = () => new Response(new Uint8Array(1000));

// Clica e espera o download sair (a consulta da URL vem antes).
async function suggest() {
  await userEvent.click(suggestButton());
  await waitFor(() => expect(downloads).toHaveLength(1));
}
const deliver = async (index = 0) => {
  await act(async () => downloads[index]?.reply(body()));
};
// Espera os cálculos terminarem (inclusive os cancelados): um resultado que não devia aparecer já teria aparecido.
const settleRun = () => act(async () => void (await Promise.allSettled(runs)));
const filled = () => waitFor(() => expect(times()).toEqual(ALL));

describe('C-05: a sugestão só preenche buracos', () => {
  it('sem marcas: preenche as quatro nas pausas, o documento fica sujo e nada é gravado', async () => {
    renderEditor();
    expect(screen.getByText('“Sugerir tempos” usa as pausas do áudio. Você confere antes de salvar.')).toBeTruthy();
    await suggest();
    expect(downloads[0]?.init).toMatchObject({ cache: 'no-store', mode: 'cors', credentials: 'omit' });
    expect(suggestButton().getAttribute('aria-disabled')).toBe('true');
    expect(suggestButton().textContent).toContain('Calculando… 0%');
    expect(document.activeElement).toBe(suggestButton());
    await deliver();
    await filled();
    expect(footer()).toBe('Mudanças não salvas');
    expect(screen.queryByRole('button', { name: 'Sugerir tempos' })).toBeNull();
  });

  it('buraco no meio: as marcas feitas à mão não mudam', async () => {
    renderEditor(build([[0, 1500], null, null, [6000, 8300]]));
    await suggest();
    await deliver();
    await waitFor(() => expect(times()[1]).not.toBe('sem tempo'));
    expect([times()[0], times()[3]]).toEqual(['0:00.0 – 0:01.5', '0:06.0 – 0:08.3']);
    expect(times()[1]).toMatch(/^0:01\.5 – 0:04\.1$/);
    expect(times()[2]).toMatch(/^0:04\.1 – 0:06\.0$/);
  });
});

describe('C-06: o que muda no meio descarta o resultado', () => {
  const discarded = () => screen.findByText('A sugestão foi descartada.');
  const editFirst = async () => {
    await userEvent.click(button(/^Texto e frases/));
    await userEvent.click(screen.getByRole('button', { name: /^\d+\s*Aaaaaa/ }));
    await userEvent.click(button('Editar'));
    await userEvent.type(screen.getByRole('textbox', { name: 'Frase 1' }), ' mais{Enter}');
    await userEvent.click(button(/^Áudio/));
  };

  it('frase editada: nada é preenchido e a tela avisa; "Entendi" volta o foco a "Sugerir tempos"', async () => {
    renderEditor();
    await suggest();
    await editFirst();
    await deliver();
    expect(await discarded()).toBeTruthy();
    expect(screen.queryByText(/0:00\.0 –/)).toBeNull();
    await userEvent.click(button('Entendi'));
    expect(screen.queryByText('A sugestão foi descartada.')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(suggestButton()));
  });

  it('tempo ajustado: nada é preenchido', async () => {
    renderEditor(build([[0, 1500], null, null, null]));
    await suggest();
    await userEvent.click(within(row(0)).getByRole('button'));
    await userEvent.click(button('Fim: mais 0,1 segundo'));
    await deliver();
    await discarded();
    expect(times()).toEqual(['0:00.0 – 0:01.6', 'sem tempo', 'sem tempo', 'sem tempo']);
  });

  it('tradução digitada não descarta', async () => {
    renderEditor();
    await suggest();
    await userEvent.click(button(/^Traduções/));
    await userEvent.type(screen.getAllByRole('textbox')[0] as HTMLElement, 'tradução');
    await userEvent.click(button(/^Áudio/));
    await deliver();
    await filled();
  });

  it('áudio trocado em outra aba (a URL vem de outro arquivo): descarta, avisa e nem baixa', async () => {
    renderEditor();
    rig.catalog.set(A, audio(A, { audioFileId: newId(), durationMs: DURATION_MS }));
    await userEvent.click(suggestButton());
    await discarded();
    expect(downloads).toHaveLength(0);
    expect(times()).toEqual(EMPTY);
    expect(audioServer.getTextAudios).toHaveBeenCalled();
  });

  it('o áudio da tela mudou durante o download: descarta', async () => {
    const { source } = renderEditor();
    await suggest();
    act(() => void queryClient.setQueryData(textKeys.audios(source.id), [audioFor(A)]));
    await deliver();
    await discarded();
    expect(times()).toEqual(EMPTY);
  });

  it('trocar o áudio nesta aba cancela sem aviso', async () => {
    renderEditor();
    await suggest();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File([new Uint8Array(2000)], 'novo.mp3', { type: 'audio/mpeg' }));
    await waitFor(() => expect(downloads[0]?.init.signal?.aborted).toBe(true));
    await deliver();
    await settleRun();
    expect(times()).toEqual(EMPTY);
    expect(screen.queryByText('A sugestão foi descartada.')).toBeNull();
    expect(suggestButton().textContent).toContain('Sugerir tempos');
  });

  it('clique duplo calcula uma vez', async () => {
    renderEditor();
    const target = suggestButton();
    // Os dois cliques antes de a tela redesenhar o botão desligado.
    act(() => {
      fireEvent.click(target);
      fireEvent.click(target);
    });
    await waitFor(() => expect(downloads.length).toBeGreaterThan(0));
    expect(runs).toHaveLength(1);
    expect(downloads).toHaveLength(1);
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
  });

  it('entrar na marcação cancela e não muda nada', async () => {
    renderEditor();
    await suggest();
    act(() => setMarking(true));
    await waitFor(() => expect(downloads[0]?.init.signal?.aborted).toBe(true));
    await deliver();
    await settleRun();
    act(() => setMarking(false));
    expect(times()).toEqual(EMPTY);
    expect(footer()).toBe('Salvo');
  });

  it('sair da tela cancela', async () => {
    const { unmount } = renderEditor();
    await suggest();
    unmount();
    expect(downloads[0]?.init.signal?.aborted).toBe(true);
  });

  it('trocar de variante e de passo não interrompe: aplica na variante que pediu', async () => {
    renderEditor();
    await suggest();
    await userEvent.click(button(/^Com contrações/));
    await userEvent.click(button(/^Texto e frases/));
    await deliver();
    await settleRun();
    await userEvent.click(button(/^Áudio/));
    await userEvent.click(button(/^Sem contrações/));
    await filled();
  });
});

describe('C-07: falhas avisam e deixam tentar de novo ou marcar tocando', () => {
  const alert = async (title: string) => expect(await screen.findByText(title)).toBeTruthy();

  it('sem rede: aviso; "Tentar de novo" pede URL nova e preenche', async () => {
    renderEditor();
    await suggest();
    await act(async () => downloads[0]?.fail());
    await alert('Não foi possível baixar o áudio.');
    expect(times()).toEqual(EMPTY);
    await userEvent.click(button('Tentar de novo'));
    await waitFor(() => expect(downloads).toHaveLength(2));
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Não foi possível baixar o áudio.')).toBeNull();
    await deliver(1);
    await filled();
  });

  it('download recusado: o mesmo aviso', async () => {
    renderEditor();
    await suggest();
    await act(async () => downloads[0]?.reply(new Response('<Error/>', { status: 403 })));
    await alert('Não foi possível baixar o áudio.');
  });

  it('consulta da URL falha: o mesmo aviso', async () => {
    renderEditor();
    rig.failNextFetch();
    await userEvent.click(suggestButton());
    await alert('Não foi possível baixar o áudio.');
  });

  it('áudio ilegível: manda marcar tocando, e o botão abre a marcação', async () => {
    unreadable = true;
    renderEditor();
    await suggest();
    await deliver();
    await alert('Não foi possível ler este áudio.');
    await userEvent.click(button('Marcar tocando'));
    expect(await screen.findByRole('button', { name: /Começar/ })).toBeTruthy();
  });

  it('poucas pausas: nada preenchido, anunciado, com "Marcar tocando"', async () => {
    blocks = [[0, 8.3]];
    renderEditor();
    await suggest();
    await deliver();
    const text = 'Há poucas pausas neste áudio para sugerir os tempos. Nada foi preenchido.';
    await waitFor(() => expect(screen.getAllByRole('status').map((item) => item.textContent)).toContain(text));
    expect(times()).toEqual(EMPTY);
    expect(button('Marcar tocando')).toBeTruthy();
  });
});

// Uma pausa de 0,2 s entre a segunda e a terceira fala: curta demais para dar certeza.
const SHORT_PAUSE = [
  [0, 1.2],
  [1.8, 4.0],
  [4.2, 5.7],
  [6.3, 8.3],
] as const;

const checks = () => SENTENCES.flatMap((_, index) => (within(row(index)).queryByText('Conferir') ? [index] : []));
const announced = () => screen.getAllByRole('status').map((item) => item.textContent);
const open = (index: number) => userEvent.click(within(row(index)).getAllByRole('button')[0] as HTMLElement);

async function suggested(marks?: Parameters<typeof build>[0]) {
  blocks = SHORT_PAUSE;
  const view = renderEditor(build(marks));
  await suggest();
  await deliver();
  await waitFor(() => expect(checks().length).toBeGreaterThan(0));
  // O anúncio entra um instante depois de a região montar.
  await waitFor(() => expect(announced().join()).toContain('Sugestão pronta'));
  return view;
}

// "Ouvir trecho" da frase aberta, até o elemento começar a tocar.
async function listen() {
  await act(async () => {
    await userEvent.click(button('Ouvir trecho'));
    await settle();
    rig.element.loaded();
    rig.element.startPlayback();
  });
}
const play = (seconds: number) =>
  act(async () => {
    rig.element.advance(seconds);
    rig.runFrame();
  });

describe('C-08: conferir o que foi sugerido', () => {
  it('avisa quantas ganharam tempo e pedem conferência, anuncia e leva o foco ao aviso', async () => {
    await suggested();
    expect(checks()).toEqual([1]);
    const text = 'Sugestão pronta: 4 frases ganharam tempo. 1 pede conferência: ouça o trecho ou ajuste o tempo.';
    expect(announced()).toContain(text);
    const notice = button('Desfazer sugestão').closest('[tabindex="-1"]');
    await waitFor(() => expect(document.activeElement).toBe(notice));
  });

  it('"Próxima para conferir" abre o ajuste da frase marcada e leva o foco a ela', async () => {
    await suggested();
    await userEvent.click(button('Próxima para conferir'));
    const line = within(row(1)).getAllByRole('button')[0];
    expect(line?.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(line);
  });

  it('ouvir o trecho inteiro tira a marca, sem novo anúncio e com "Tudo conferido"', async () => {
    await suggested();
    const before = announced();
    await open(1);
    await listen();
    await play(1);
    expect(checks()).toEqual([1]);
    await play(5);
    expect(checks()).toEqual([]);
    expect(screen.getByText('Tudo conferido.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Próxima para conferir' })).toBeNull();
    expect(announced()).toEqual(before);
  });

  it('"Salve para guardar os tempos." sai depois de salvar', async () => {
    await suggested();
    await open(1);
    await listen();
    await play(5);
    expect(screen.getByText(/Salve para guardar os tempos\./)).toBeTruthy();
    await userEvent.click(button('Salvar'));
    await waitFor(() => expect(footer()).toBe('Salvo'));
    expect(screen.getByText('Tudo conferido.')).toBeTruthy();
    expect(screen.queryByText(/Salve para guardar os tempos\./)).toBeNull();
  });

  it('parar ou pular dentro do trecho mantém a marca', async () => {
    await suggested();
    await open(1);
    await listen();
    await play(1);
    await act(async () => getPlayer()?.seekTo(3900));
    await play(10);
    expect(checks()).toEqual([1]);
  });

  it('ajustar o tempo tira a marca da frase ajustada', async () => {
    await suggested();
    await open(1);
    await userEvent.click(button('Fim: mais 0,1 segundo'));
    expect(checks()).toEqual([]);
  });

  it('só a marca mudando não suja o documento já salvo', async () => {
    await suggested();
    await userEvent.click(button('Salvar'));
    await waitFor(() => expect(footer()).toBe('Salvo'));
    expect(checks()).toEqual([1]);
    await open(1);
    await listen();
    await play(5);
    expect(checks()).toEqual([]);
    expect(footer()).toBe('Salvo');
  });
});

describe('C-05: desfazer apaga só o sugerido', () => {
  it('com buraco no meio: as marcas à mão ficam e o ajustado depois também sai; o foco volta', async () => {
    renderEditor(build([[0, 1500], null, null, [6000, 8300]]));
    await suggest();
    await deliver();
    await screen.findByRole('button', { name: 'Desfazer sugestão' });
    await waitFor(() => expect(announced().join()).toContain('As outras marcações não mudaram.'));
    await open(1);
    await userEvent.click(button('Fim: mais 0,1 segundo'));
    await userEvent.click(button('Desfazer sugestão'));
    expect(times()).toEqual(['0:00.0 – 0:01.5', 'sem tempo', 'sem tempo', '0:06.0 – 0:08.3']);
    expect(screen.queryByRole('button', { name: 'Desfazer sugestão' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(suggestButton()));
  });
});

describe('C-05: a marca não sobrevive aos tempos', () => {
  it('"Recomeçar" tira a sugestão: não sobra aviso nem desfazer que apague o que for marcado depois', async () => {
    renderEditor();
    await suggest();
    await deliver();
    await filled();
    await userEvent.click(button('Recomeçar'));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Recomeçar' }));
    expect(times()).toEqual(EMPTY);
    expect(screen.queryByRole('button', { name: 'Desfazer sugestão' })).toBeNull();
  });
});

const hasActions = () => [
  screen.queryByRole('button', { name: 'Desfazer sugestão' }) !== null,
  screen.queryByRole('button', { name: 'Próxima para conferir' }) !== null,
];

// Sugere (uma frase a conferir) e divide a última frase: sobra uma sem tempo, e "Sugerir tempos" volta.
async function suggestedThenSplit() {
  await suggested();
  await userEvent.click(button(/^Texto e frases/));
  await userEvent.click(screen.getByRole('button', { name: /^\d+\s*Dddddddddd/ }));
  await userEvent.click(button('Dividir'));
  await userEvent.click(button(/^Dividir depois de/));
  await userEvent.click(button(/^Áudio/));
}
async function suggestAgain() {
  await userEvent.click(suggestButton());
  await waitFor(() => expect(downloads).toHaveLength(2));
}

describe('C-08: sugerir de novo não tira o desfazer nem o conferir', () => {
  it('durante o cálculo', async () => {
    await suggestedThenSplit();
    await suggestAgain();
    expect(hasActions()).toEqual([true, true]);
  });

  it.each([
    ['sem download', async () => act(async () => downloads[1]?.fail()), 'Não foi possível baixar o áudio.'],
    [
      'ilegível',
      async () => {
        unreadable = true;
        await deliver(1);
      },
      'Não foi possível ler este áudio.',
    ],
    [
      'poucas pausas',
      async () => {
        blocks = [[0, 8.3]];
        await deliver(1);
      },
      'Há poucas pausas neste áudio para sugerir os tempos.',
    ],
  ])('%s: a falha aparece junto', async (_name, fail, title) => {
    await suggestedThenSplit();
    await suggestAgain();
    await fail();
    expect(await screen.findByText(title)).toBeTruthy();
    expect(hasActions()).toEqual([true, true]);
  });

  it('descartado e "Entendi"', async () => {
    await suggestedThenSplit();
    await suggestAgain();
    await open(0);
    await userEvent.click(button('Fim: mais 0,1 segundo'));
    await deliver(1);
    await userEvent.click(await screen.findByRole('button', { name: 'Entendi' }));
    expect(hasActions()).toEqual([true, true]);
  });

  it('cancelado ao entrar na marcação', async () => {
    await suggestedThenSplit();
    await suggestAgain();
    act(() => setMarking(true));
    await waitFor(() => expect(downloads[1]?.init.signal?.aborted).toBe(true));
    act(() => setMarking(false));
    expect(hasActions()).toEqual([true, true]);
  });
});

describe('C-06: recarregar, apagar e salvar no meio do cálculo', () => {
  it('"Carregar a versão salva" descarta e avisa na variante recarregada', async () => {
    const { source } = renderEditor();
    vi.mocked(texts.saveText).mockResolvedValue({ status: 'conflict', currentRevision: 5 });
    vi.mocked(texts.getText).mockResolvedValue({
      status: 'found',
      text: { ...source, revision: 5 },
      userTags: [],
      markOffsetMs: 150,
    });
    await suggest();
    await userEvent.click(button('Salvar'));
    await userEvent.click(await screen.findByRole('button', { name: 'Carregar a versão salva' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Carregar a versão salva' })).toBeNull());
    expect(downloads[0]?.init.signal?.aborted).toBe(false);
    await deliver();
    expect(await screen.findByText('A sugestão foi descartada.')).toBeTruthy();
    expect(times()).toEqual(EMPTY);
  });

  it('apagar a variante cancela', async () => {
    renderEditor();
    await suggest();
    await userEvent.click(button(/^Texto e frases/));
    await userEvent.click(button('Apagar'));
    await userEvent.click(button('Apagar variante'));
    await waitFor(() => expect(downloads[0]?.init.signal?.aborted).toBe(true));
  });

  it('salvar no meio: aplica depois, como mudança não salva', async () => {
    renderEditor();
    await suggest();
    await userEvent.click(button(/^Traduções/));
    await userEvent.type(screen.getAllByRole('textbox')[0] as HTMLElement, 'tradução');
    await userEvent.click(button('Salvar'));
    await waitFor(() => expect(footer()).toBe('Salvo'));
    await userEvent.click(button(/^Áudio/));
    await deliver();
    await filled();
    expect(footer()).toBe('Mudanças não salvas');
  });
});

describe('C-08: foco, anúncio e marca ao voltar', () => {
  it('o foco no botão de outra variante não faz o foco pular ao voltar', async () => {
    const source = build();
    const other = source.variants[1];
    if (other === undefined) throw new Error('sem segunda variante');
    other.audioFileId = newId();
    renderEditor(source, audioFor(other.id, other.audioFileId));
    await suggest();
    await userEvent.click(button(/^Com contrações/));
    suggestButton().focus();
    await deliver();
    await settleRun();
    await userEvent.click(button(/^Sem contrações/));
    await filled();
    const notice = button('Desfazer sugestão').closest('[tabindex="-1"]');
    expect(document.activeElement).not.toBe(notice);
  });

  it('cálculo que termina em outro passo: a região volta vazia e o texto entra depois', async () => {
    renderEditor();
    await suggest();
    await userEvent.click(button(/^Texto e frases/));
    await deliver();
    await settleRun();
    fireEvent.click(button(/^Áudio/));
    const region = within(screen.getByRole('region', { name: 'Marcação' })).getByRole('status');
    expect(region.textContent).toBe('');
    await waitFor(() => expect(region.textContent).toContain('Sugestão pronta'));
  });

  it('texto editado enquanto o trecho toca: a marca fica', async () => {
    await suggested();
    await open(1);
    await listen();
    await play(1);
    await userEvent.click(button(/^Texto e frases/));
    await userEvent.click(screen.getByRole('button', { name: /^\d+\s*Bbbbbbbbb/ }));
    await userEvent.click(button('Editar'));
    await userEvent.type(screen.getByRole('textbox', { name: 'Frase 2' }), ' mais{Enter}');
    await play(5);
    await userEvent.click(button(/^Áudio/));
    expect(within(screen.getByText(/mais$/).closest('li') as HTMLElement).getByText('Conferir')).toBeTruthy();
  });
});

// Cada fala com uma pausa curta no meio, onde a frase dividida ganha a divisa.
const MID_PAUSES = [
  [0, 0.5],
  [0.7, 1.2],
  [1.8, 2.6],
  [2.8, 3.6],
  [4.2, 5.7],
  [6.3, 7.2],
  [7.4, 8.3],
] as const;

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];
const rowTimes = () => rows().map((item) => /\d:\d\d\.\d – \d:\d\d\.\d|sem tempo/.exec(item.textContent)?.[0] ?? '');
const span = (text = '') => text.split(' – ');

describe('C-05: sugerir de novo depois de dividir uma frase sugerida', () => {
  it.each([
    ['primeira', 0, /^\d+\s*Aaaaaa aaaaaa/],
    ['do meio', 1, /^\d+\s*Bbbbbbbbb bbbbbbbbb/],
    ['última', 3, /^\d+\s*Dddddddddd dddddddddd/],
  ])(
    '%s: só as duas partes ganham tempo, no trecho antigo; o desfazer apaga as duas rodadas',
    async (_name, at, line) => {
      blocks = MID_PAUSES;
      renderEditor();
      await suggest();
      await deliver();
      await waitFor(() => expect(rowTimes()).not.toContain('sem tempo'));
      const before = rowTimes();

      await userEvent.click(button(/^Texto e frases/));
      await userEvent.click(screen.getByRole('button', { name: line }));
      await userEvent.click(button('Dividir'));
      await userEvent.click(button(/^Dividir depois de/));
      await userEvent.click(button(/^Áudio/));
      const split = rowTimes();
      expect(split).toEqual([...before.slice(0, at), 'sem tempo', 'sem tempo', ...before.slice(at + 1)]);

      await suggestAgain();
      await deliver(1);
      await waitFor(() => expect(rowTimes()).not.toContain('sem tempo'));
      const after = rowTimes();
      expect([...after.slice(0, at), ...after.slice(at + 2)]).toEqual([
        ...before.slice(0, at),
        ...before.slice(at + 1),
      ]);
      const [start, end] = span(before[at]);
      const [first, second] = [span(after[at]), span(after[at + 1])];
      expect([first[0], second[1]]).toEqual([start, end]);
      expect(first[1]).toBe(second[0]);
      expect(first[1]).not.toBe(start);
      expect(first[1]).not.toBe(end);

      const doubts = screen.queryAllByText('Conferir').length;
      const summary = screen.getByText('Sugestão pronta: 5 frases ganharam tempo.').parentElement?.textContent ?? '';
      expect(/(\d+) pedem? conferência/.exec(summary)?.[1] ?? '0').toBe(String(doubts));
      expect(hasActions()).toEqual([true, doubts > 0]);

      await userEvent.click(button('Desfazer sugestão'));
      expect(rowTimes()).toEqual(Array.from({ length: 5 }, () => 'sem tempo'));
    },
  );
});

const marking = () => within(screen.getByRole('region', { name: 'Marcação' })).getByRole('status');
const leave = () => fireEvent.click(button(/^Texto e frases/));
const comeBack = () => fireEvent.click(button(/^Áudio/));
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

describe('C-06: áudio trocado em outra aba e salvo no meio do cálculo', () => {
  it('com a releitura dos áudios pendente, descarta: os tempos eram do áudio antigo', async () => {
    renderEditor();
    vi.mocked(audioServer.getTextAudios).mockImplementation(() => new Promise<TextAudio[]>(() => undefined));
    vi.mocked(texts.saveText).mockImplementation(async ({ data }) => {
      const text = echoSaved(data);
      const [first] = text.variants;
      if (first !== undefined) first.audioFileId = newId();
      return { status: 'saved', text, timingsDiscarded: [] };
    });
    await suggest();
    await userEvent.click(button(/^Traduções/));
    await userEvent.type(screen.getAllByRole('textbox')[0] as HTMLElement, 'tradução');
    await userEvent.click(button('Salvar'));
    await waitFor(() => expect(footer()).toBe('Salvo'));
    await userEvent.click(button(/^Áudio/));
    await deliver();
    await settleRun();
    expect(times()).toEqual(EMPTY);
    expect(screen.getByText('A sugestão foi descartada.')).toBeTruthy();
  });
});

describe('C-08: cada resultado é anunciado uma vez', () => {
  it('quem já ouviu não ouve de novo ao voltar, nem com o número velho', async () => {
    await suggested();
    leave();
    comeBack();
    await wait(250);
    expect(marking().textContent).toBe('');
  });

  it('a falha ouvida volta sem se anunciar', async () => {
    renderEditor();
    await suggest();
    await act(async () => downloads[0]?.fail());
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível baixar o áudio.');
    await wait(250);
    leave();
    comeBack();
    expect(screen.getByText('Não foi possível baixar o áudio.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('terminou fora do passo 3: anuncia na primeira volta; sair antes do anúncio não o gasta', async () => {
    renderEditor();
    await suggest();
    leave();
    await deliver();
    await settleRun();
    comeBack();
    // Sai antes de o texto entrar: o temporizador tem de ser limpo.
    leave();
    await wait(250);
    comeBack();
    await waitFor(() => expect(marking().textContent).toContain('Sugestão pronta'));
  });
});

describe('C-07: avisos velhos e texto depois de falha', () => {
  it('"Carregar a versão salva" tira o aviso de falha anterior', async () => {
    const { source } = renderEditor();
    vi.mocked(texts.saveText).mockResolvedValue({ status: 'conflict', currentRevision: 5 });
    vi.mocked(texts.getText).mockResolvedValue({
      status: 'found',
      text: { ...source, revision: 5 },
      userTags: [],
      markOffsetMs: 150,
    });
    await suggest();
    await act(async () => downloads[0]?.fail());
    await screen.findByText('Não foi possível baixar o áudio.');
    await userEvent.click(button('Salvar'));
    await userEvent.click(await screen.findByRole('button', { name: 'Carregar a versão salva' }));
    await waitFor(() => expect(screen.queryByText('Não foi possível baixar o áudio.')).toBeNull());
  });

  it('depois de uma falha o aviso não diz "Sugestão pronta"', async () => {
    await suggestedThenSplit();
    await suggestAgain();
    await act(async () => downloads[1]?.fail());
    await screen.findByText('Não foi possível baixar o áudio.');
    expect(screen.queryByText(/Sugestão pronta:/, { selector: 'b' })).toBeNull();
    // A dividida perdeu os tempos: sobram três, uma a conferir.
    expect(screen.getByText('3 frases têm tempo sugerido.').parentElement?.textContent).toContain('1 pede conferência');
  });
});

describe('C-05: a frase já conferida continua sugerida', () => {
  it('"Desfazer sugestão" a apaga também', async () => {
    await suggested();
    await open(1);
    await listen();
    await play(5);
    expect(checks()).toEqual([]);
    await userEvent.click(button('Desfazer sugestão'));
    expect(times()).toEqual(EMPTY);
  });
});
