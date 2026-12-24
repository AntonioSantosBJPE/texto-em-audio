import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAudio } from '@/domain/audio';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource, Step } from './editor-model';
import type { SaveTextInput } from './schemas';

// Bordas: a rede (server functions e o PUT ao storage) e a leitura do arquivo (o decodificador é do navegador).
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
const listAudios = vi.mocked(audioServer.getTextAudios);
const startUpload = vi.mocked(audioServer.startAudioUpload);
const confirmUpload = vi.mocked(audioServer.confirmAudioUpload);
const read = vi.mocked(reader.readAudio);
const put = vi.mocked(transfer.putFile);

// Cada chamada fica aberta até o teste responder: a ordem das respostas é do teste.
type Pending<I, R> = { input: I; reply: (value: R) => void; fail: () => void };
type StartReply = Awaited<ReturnType<typeof audioServer.startAudioUpload>>;
type ConfirmReply = Awaited<ReturnType<typeof audioServer.confirmAudioUpload>>;
type Put = { options: import('./audio-transfer').PutOptions; ok: () => void; fail: () => void };
let reads: Pending<File, { durationMs: number; peaks: number[] }>[];
let starts: Pending<{ variantId: string; fileName: string; sizeBytes: number }, StartReply>[];
let confirms: Pending<{ audioFileId: string; variantId: string; durationMs: number; peaks: number[] }, ConfirmReply>[];
let puts: Put[];
let saves: Pending<SaveTextInput, { status: 'saved'; text: TextDocument; timingsDiscarded: string[] }>[];
let serverAudios: TextAudio[];
let abortablePut: boolean;
let queryClient: QueryClient;

const PEAKS = new Array(1000).fill(40);
const EXPIRES = '2026-12-10T12:00:00.000Z';

function stubServer() {
  read.mockImplementation(
    (file) =>
      new Promise((resolve, reject) => {
        reads.push({
          input: file as File,
          reply: resolve,
          fail: () => reject(new reader.AudioUnreadable()),
        });
      }),
  );
  startUpload.mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        starts.push({ input: data, reply: resolve, fail: () => reject(new Error('rede')) });
      }),
  );
  put.mockImplementation(
    (options) =>
      new Promise<void>((resolve, reject) => {
        puts.push({ options, ok: resolve, fail: () => reject(new transfer.TransferFailed()) });
        if (abortablePut) options.signal.addEventListener('abort', () => reject(new transfer.TransferAborted()));
      }),
  );
  confirmUpload.mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        confirms.push({ input: data, reply: resolve, fail: () => reject(new Error('rede')) });
      }),
  );
  save.mockImplementation(
    ({ data }) =>
      new Promise((resolve) => {
        saves.push({
          input: data as SaveTextInput,
          reply: resolve,
          fail: () => undefined,
        });
      }),
  );
  listAudios.mockImplementation(async () => [...serverAudios]);
}

const A = newId();
const B = newId();
function twoVariants(): TextDocument {
  return savedText({
    title: 'Oliver Grant',
    variants: [
      { id: A, label: 'Sem contrações', audioFileId: null, fullTranslation: '', sentences: [] },
      { id: B, label: 'Com contrações', audioFileId: null, fullTranslation: '', sentences: [] },
    ],
  });
}
const oneVariant = () => savedText({ title: 'Oliver Grant' });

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
      onStepChange={setStep}
    />
  );
}

function renderStep3(text: TextDocument = twoVariants(), initial: Step = 3) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['texts', 'audios', text.id], serverAudios);
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness source={{ kind: 'edit', text }} initial={initial} />
    </QueryClientProvider>,
  );
}

const user = () => userEvent.setup({ applyAccept: false });
const mp3 = (name = 'oliver-grant.mp3', size = 1.2 * 1024 * 1024) => {
  const file = new File(['x'], name, { type: 'audio/mpeg' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const fileInput = () => screen.getByLabelText('Arquivo de áudio') as HTMLInputElement;
// Como o navegador: o diálogo de arquivos devolve o arquivo ao campo sem tirar o foco do botão que o abriu.
const pickFile = async (file: File) => {
  fireEvent.change(fileInput(), { target: { files: [file] } });
  await flush();
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tab = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
const stepButton = (n: 1 | 2 | 3) =>
  screen.getByRole('button', { name: n === 1 ? /^Texto e frases/ : n === 2 ? /^Traduções e notas/ : /^Áudio/ });
const uploadCard = () => screen.getByRole('group', { name: 'Envio do áudio' });
const flush = () => act(async () => {});
const audioFor = (variantId: string, extra: Partial<TextAudio> = {}): TextAudio => ({
  id: newId(),
  variantId,
  fileName: 'oliver-grant.mp3',
  sizeBytes: 1.2 * 1024 * 1024,
  durationMs: 36_000,
  peaks: PEAKS,
  ...extra,
});

// Leva um envio até o PUT em andamento.
async function toSending(file = mp3()) {
  await pickFile(file);
  reads.at(-1)?.reply({ durationMs: 36_000, peaks: PEAKS });
  await waitFor(() => expect(starts.length).toBeGreaterThan(0));
  const started = starts.at(-1);
  started?.reply({
    status: 'ok',
    audioFileId: newId(),
    upload: { url: 'http://storage.test/a', headers: { 'content-type': 'audio/mpeg' }, expiresAt: EXPIRES },
  });
  await waitFor(() => expect(puts.length).toBeGreaterThan(0));
}

beforeEach(() => {
  reads = [];
  starts = [];
  confirms = [];
  puts = [];
  saves = [];
  serverAudios = [];
  abortablePut = true;
  stubServer();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-09: estados do passo 3', () => {
  it('sem áudio: a área de soltar, com o limite e a regra do envio', () => {
    renderStep3(oneVariant());
    expect(screen.getByText('Arraste o áudio aqui')).toBeTruthy();
    expect(button('Escolher arquivo')).toBeTruthy();
    expect(screen.getByText('MP3 ou M4A · até 50 MB')).toBeTruthy();
    expect(screen.getByText('O áudio é salvo sozinho quando o envio termina.')).toBeTruthy();
  });

  it('com mais de uma variante diz "um áudio por variante"', () => {
    renderStep3();
    expect(screen.getByText('MP3 ou M4A · até 50 MB · um áudio por variante')).toBeTruthy();
  });

  it('formato não aceito: mostra o erro e nada é lido nem enviado', async () => {
    renderStep3(oneVariant());
    await pickFile(new File(['x'], 'voz.wav', { type: 'audio/wav' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Este arquivo não é MP3 nem M4A.');
    expect(read).not.toHaveBeenCalled();
    expect(startUpload).not.toHaveBeenCalled();
  });

  it('grande demais: diz o tamanho e o limite', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3('longo.mp3', 72 * 1024 * 1024));
    expect((await screen.findByRole('alert')).textContent).toBe('O arquivo tem 72 MB. O limite é 50 MB.');
    expect(read).not.toHaveBeenCalled();
  });

  it('exatamente 50 MB passa; um byte acima não', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3('limite.mp3', 50 * 1024 * 1024 + 1));
    expect((await screen.findByRole('alert')).textContent).toContain('O limite é 50 MB.');
    expect(read).not.toHaveBeenCalled();
    await pickFile(mp3('limite.mp3', 50 * 1024 * 1024));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('arquivo vazio tem o mesmo texto de "não deu para ler"', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3('vazio.mp3', 0));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível ler este áudio. O arquivo pode estar corrompido.',
    );
    expect(read).not.toHaveBeenCalled();
  });

  it('nome acima de 255 é encurtado, mantendo a extensão, sem erro na tela', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3(`${'a'.repeat(300)}.mp3`));
    reads[0]?.reply({ durationMs: 1000, peaks: PEAKS });
    await waitFor(() => expect(starts).toHaveLength(1));
    expect(starts[0]?.input.fileName).toHaveLength(255);
    expect(starts[0]?.input.fileName.endsWith('.mp3')).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('lendo o arquivo: mostra nome, tamanho, "Lendo o áudio…" e Cancelar', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3());
    expect(screen.getByText('oliver-grant.mp3')).toBeTruthy();
    expect(screen.getByText('1,2 MB')).toBeTruthy();
    expect(within(uploadCard()).getByRole('status').textContent).toBe('Lendo o áudio…');
    expect(button('Cancelar')).toBeTruthy();
  });

  it('não deu para ler: volta à área de soltar com o erro', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3());
    reads[0]?.fail();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível ler este áudio. O arquivo pode estar corrompido.',
    );
    expect(button('Escolher arquivo')).toBeTruthy();
    expect(startUpload).not.toHaveBeenCalled();
  });

  it('enviando: pede o envio da variante certa e usa exatamente a URL e os cabeçalhos devolvidos', async () => {
    renderStep3(oneVariant());
    await toSending();
    expect(starts[0]?.input).toEqual({
      variantId: expect.any(String),
      fileName: 'oliver-grant.mp3',
      sizeBytes: 1.2 * 1024 * 1024,
    });
    expect(puts[0]?.options.url).toBe('http://storage.test/a');
    expect(puts[0]?.options.headers).toEqual({ 'content-type': 'audio/mpeg' });
    act(() => puts[0]?.options.onProgress(40));
    expect(screen.getByText('Enviando… 40%')).toBeTruthy();
    expect((screen.getByRole('progressbar', { name: 'Envio do áudio' }) as HTMLProgressElement).value).toBe(40);
  });

  it('conferindo: barra cheia, "Conferindo…" e Cancelar desligado', async () => {
    renderStep3(oneVariant());
    await toSending();
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    expect(screen.getByText('Conferindo…')).toBeTruthy();
    expect(button('Cancelar').getAttribute('aria-disabled')).toBe('true');
    expect(confirms[0]?.input).toMatchObject({ durationMs: 36_000, peaks: PEAKS });
  });

  it('pronto: nome, duração, tamanho e Trocar; e a barra e a lista passam a contar o áudio', async () => {
    const text = oneVariant();
    renderStep3(text);
    await toSending();
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    const done = audioFor(text.variants[0]?.id ?? '');
    serverAudios.push(done);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: done } as ConfirmReply));
    expect(await screen.findByText('0:36 · 1,2 MB')).toBeTruthy();
    expect(button('Trocar')).toBeTruthy();
    expect(stepButton(3).textContent).toContain('0/2 marcadas');
    expect(queryClient.getQueryState(['texts', 'list'])).toBeUndefined();
  });

  it('falha de rede no envio: mensagem, "Tentar de novo" sem pedir o arquivo e "Escolher outro arquivo"', async () => {
    renderStep3(oneVariant());
    await toSending();
    act(() => puts[0]?.fail());
    expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível enviar o áudio.');
    expect(button('Escolher outro arquivo')).toBeTruthy();
    await user().click(button('Tentar de novo'));
    await waitFor(() => expect(starts).toHaveLength(2));
    expect(read).toHaveBeenCalledTimes(1);
    expect(starts[1]?.input.fileName).toBe('oliver-grant.mp3');
  });

  it('falha de rede só na confirmação: "Tentar de novo" repete só a confirmação', async () => {
    renderStep3(oneVariant());
    await toSending();
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    act(() => confirms[0]?.fail());
    await screen.findByRole('alert');
    await user().click(button('Tentar de novo'));
    await waitFor(() => expect(confirms).toHaveLength(2));
    expect(startUpload).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledTimes(1);
    expect(confirms[1]?.input.audioFileId).toBe(confirms[0]?.input.audioFileId);
  });

  it.each(['file-missing', 'mismatch', 'invalid'] as const)(
    'confirmação "%s": mostra o erro e "Tentar de novo" refaz o envio inteiro com o mesmo arquivo',
    async (status) => {
      renderStep3(oneVariant());
      await toSending();
      act(() => puts[0]?.ok());
      await waitFor(() => expect(confirms).toHaveLength(1));
      await act(async () => confirms[0]?.reply({ status } as ConfirmReply));
      expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível enviar o áudio.');
      await user().click(button('Tentar de novo'));
      await waitFor(() => expect(starts).toHaveLength(2));
      expect(read).toHaveBeenCalledTimes(1);
      expect(starts[1]?.input.fileName).toBe('oliver-grant.mp3');
    },
  );

  it('variante que não existe mais: diz para recarregar e não oferece repetir', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3());
    reads[0]?.reply({ durationMs: 1000, peaks: PEAKS });
    await waitFor(() => expect(starts).toHaveLength(1));
    await act(async () => starts[0]?.reply({ status: 'not-found' } as StartReply));
    expect((await screen.findByRole('alert')).textContent).toBe('Esta variante não existe mais. Recarregue a página.');
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });

  it('trocando: o áudio atual continua até o novo terminar', async () => {
    const text = oneVariant();
    serverAudios = [audioFor(text.variants[0]?.id ?? '')];
    renderStep3(text);
    expect(screen.getByText('0:36 · 1,2 MB')).toBeTruthy();
    await pickFile(mp3('oliver-grant-v2.mp3', 1.3 * 1024 * 1024));
    reads[0]?.reply({ durationMs: 40_000, peaks: PEAKS });
    await waitFor(() => expect(starts).toHaveLength(1));
    expect(screen.getByText('oliver-grant-v2.mp3')).toBeTruthy();
    expect(screen.getByText('O áudio atual continua até este terminar.')).toBeTruthy();
  });
});

describe('consultas depois do envio e do Salvar', () => {
  it('confirmar deixa a lista e as buscas para refazer', async () => {
    const text = oneVariant();
    renderStep3(text);
    queryClient.setQueryData(['texts', 'list'], []);
    queryClient.setQueryData(['texts', 'search', 'oliver'], []);
    await toSending();
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    expect(queryClient.getQueryState(['texts', 'list'])?.isInvalidated).toBe(false);
    const done = audioFor(text.variants[0]?.id ?? '');
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: done } as ConfirmReply));
    expect(queryClient.getQueryState(['texts', 'list'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['texts', 'search', 'oliver'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(['texts', 'audios', text.id])).toEqual([done]);
  });

  it('Salvar refaz a consulta dos áudios do texto (variante apagada leva o áudio)', async () => {
    const u = user();
    renderStep3(oneVariant(), 1);
    await flush();
    const before = listAudios.mock.calls.length;
    await u.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await act(async () => saves[0]?.reply({ status: 'saved', text: echoSaved(saves[0].input), timingsDiscarded: [] }));
    await waitFor(() => expect(listAudios.mock.calls.length).toBeGreaterThan(before));
  });
});

describe('aba da variante e falha ao trocar', () => {
  it('a aba da variante com envio em andamento diz "enviando", também ao trocar; a outra segue como estava', async () => {
    const u = user();
    serverAudios = [audioFor(A)];
    renderStep3(twoVariants(), 3);
    expect(tab('Sem contrações').textContent).toContain('0:36');
    await toSending(mp3('novo.mp3'));
    expect(tab('Sem contrações').textContent).toContain('enviando');
    expect(tab('Com contrações').textContent).toContain('sem áudio');
    await u.click(button('Cancelar'));
    expect(tab('Sem contrações').textContent).toContain('0:36');
  });

  it('falha ao trocar: o áudio atual continua valendo e Cancelar volta a ele, com o foco em Trocar', async () => {
    const u = user();
    const text = oneVariant();
    serverAudios = [audioFor(text.variants[0]?.id ?? '')];
    renderStep3(text);
    await toSending(mp3('novo.mp3'));
    act(() => puts[0]?.fail());
    await screen.findByRole('alert');
    expect(screen.getByText('O áudio atual continua valendo.')).toBeTruthy();
    expect(button('Tentar de novo')).toBeTruthy();
    await u.click(button('Cancelar'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('oliver-grant.mp3')).toBeTruthy();
    expect(screen.getByText('0:36 · 1,2 MB')).toBeTruthy();
    expect(document.activeElement).toBe(button('Trocar'));
  });

  it('falha sem áudio anterior: nada de "continua valendo" nem de Cancelar', async () => {
    renderStep3(oneVariant());
    await toSending();
    act(() => puts[0]?.fail());
    await screen.findByRole('alert');
    expect(screen.queryByText('O áudio atual continua valendo.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
  });
});

describe('C-10: cancelar e falhar ao trocar', () => {
  it('cancelar a troca mantém o áudio antigo na tela e no servidor', async () => {
    const text = oneVariant();
    serverAudios = [audioFor(text.variants[0]?.id ?? '')];
    renderStep3(text);
    await toSending(mp3('novo.mp3'));
    await user().click(button('Cancelar'));
    expect(screen.getByText('oliver-grant.mp3')).toBeTruthy();
    expect(screen.getByText('0:36 · 1,2 MB')).toBeTruthy();
    expect(confirmUpload).not.toHaveBeenCalled();
    expect(puts[0]?.options.signal.aborted).toBe(true);
  });

  it('falhar ao trocar não mexe no áudio que já valia', async () => {
    const text = oneVariant();
    serverAudios = [audioFor(text.variants[0]?.id ?? '')];
    renderStep3(text);
    await toSending(mp3('novo.mp3'));
    act(() => puts[0]?.fail());
    await screen.findByRole('alert');
    expect(queryClient.getQueryData<TextAudio[]>(['texts', 'audios', text.id])).toEqual(serverAudios);
    expect(confirmUpload).not.toHaveBeenCalled();
  });

  it('depois de cancelar, a resposta atrasada do início do envio não sobe o arquivo nem liga o áudio', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3());
    reads[0]?.reply({ durationMs: 1000, peaks: PEAKS });
    await waitFor(() => expect(starts).toHaveLength(1));
    await user().click(button('Cancelar'));
    await act(async () =>
      starts[0]?.reply({
        status: 'ok',
        audioFileId: newId(),
        upload: { url: 'http://s/x', headers: {} },
      } as StartReply),
    );
    await flush();
    expect(put).not.toHaveBeenCalled();
    expect(confirmUpload).not.toHaveBeenCalled();
    expect(button('Escolher arquivo')).toBeTruthy();
  });

  it('depois de cancelar, o fim atrasado do PUT não confirma nada', async () => {
    abortablePut = false;
    renderStep3(oneVariant());
    await toSending();
    await user().click(button('Cancelar'));
    await act(async () => puts[0]?.ok());
    await flush();
    expect(confirmUpload).not.toHaveBeenCalled();
    expect(button('Escolher arquivo')).toBeTruthy();
  });

  it('depois de cancelar, a leitura atrasada do arquivo não começa o envio', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3());
    await user().click(button('Cancelar'));
    await act(async () => reads[0]?.reply({ durationMs: 1000, peaks: PEAKS }));
    await flush();
    expect(startUpload).not.toHaveBeenCalled();
  });

  it('escolher outro arquivo depois de cancelar não é atrapalhado pelo envio velho', async () => {
    renderStep3(oneVariant());
    await pickFile(mp3('velho.mp3'));
    await user().click(button('Cancelar'));
    await pickFile(mp3('novo.mp3'));
    await act(async () => reads[0]?.reply({ durationMs: 1000, peaks: PEAKS }));
    await flush();
    expect(startUpload).not.toHaveBeenCalled();
    expect(screen.getByText('novo.mp3')).toBeTruthy();
    expect(within(uploadCard()).getByRole('status').textContent).toBe('Lendo o áudio…');
  });
});

describe('C-11: o envio continua e termina na variante certa', () => {
  it('troca de passo no meio do envio: ao voltar, o envio segue de onde estava', async () => {
    const u = user();
    renderStep3(oneVariant());
    await toSending();
    act(() => puts[0]?.options.onProgress(60));
    await u.click(stepButton(1));
    await u.click(stepButton(3));
    expect(screen.getByText('Enviando… 60%')).toBeTruthy();
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    expect(screen.getByText('Conferindo…')).toBeTruthy();
  });

  it('troca de variante no meio do envio: cada variante envia o seu e termina na sua', async () => {
    const u = user();
    const text = twoVariants();
    renderStep3(text);
    await toSending(mp3('a.mp3'));
    await u.click(tab('Com contrações'));
    // A outra variante está livre para receber o seu arquivo.
    expect(screen.getByText('Arraste o áudio aqui')).toBeTruthy();
    await pickFile(mp3('b.mp3'));
    reads[1]?.reply({ durationMs: 2000, peaks: PEAKS });
    await waitFor(() => expect(starts).toHaveLength(2));
    expect(starts[0]?.input.variantId).toBe(A);
    expect(starts[1]?.input.variantId).toBe(B);
    // A primeira termina enquanto a pessoa está na segunda.
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    const first = audioFor(A, { fileName: 'a.mp3', durationMs: 36_000 });
    serverAudios.push(first);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: first } as ConfirmReply));
    expect(screen.getByText('b.mp3')).toBeTruthy();
    await u.click(tab('Sem contrações'));
    expect(await screen.findByText('a.mp3')).toBeTruthy();
    expect(screen.queryByText('b.mp3')).toBeNull();
    expect(stepButton(3).textContent).toContain('1/2 enviados');
  });

  it('Salvar no meio do envio não interrompe nem troca a variante do envio', async () => {
    const u = user();
    const text = twoVariants();
    renderStep3(text, 1);
    await u.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await u.click(stepButton(3));
    await u.click(tab('Com contrações'));
    await toSending(mp3('b.mp3'));
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(saves).toHaveLength(1);
    await act(async () => saves[0]?.reply({ status: 'saved', text: echoSaved(saves[0].input), timingsDiscarded: [] }));
    await waitFor(() => expect(document.querySelector('footer [role=status]')?.textContent).toBe('Salvo'));
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    expect(confirms[0]?.input.variantId).toBe(B);
    expect(puts[0]?.options.signal.aborted).toBe(false);
  });

  it('apagar a variante da tela durante o envio dela cancela o envio', async () => {
    const u = user();
    renderStep3(twoVariants(), 3);
    await u.click(tab('Com contrações'));
    await toSending(mp3('b.mp3'));
    await u.click(stepButton(1));
    await u.click(button(/^Apagar$/));
    await u.click(screen.getByRole('button', { name: 'Apagar variante' }));
    await waitFor(() => expect(puts[0]?.options.signal.aborted).toBe(true));
    expect(confirmUpload).not.toHaveBeenCalled();
  });

  it('"Concluir" fica desligado durante o envio e livre depois', async () => {
    const text = oneVariant();
    renderStep3(text);
    expect(button('Concluir').getAttribute('aria-disabled')).not.toBe('true');
    await toSending();
    expect(button('Concluir').getAttribute('aria-disabled')).toBe('true');
    await user().click(button('Cancelar'));
    expect(button('Concluir').getAttribute('aria-disabled')).not.toBe('true');
  });
});

describe('C-14: teclado, foco e anúncios', () => {
  it('o foco vai de "Escolher arquivo" a "Cancelar", a "Trocar" e de novo a "Escolher arquivo"', async () => {
    const text = oneVariant();
    renderStep3(text);
    const u = user();
    button('Escolher arquivo').focus();
    await pickFile(mp3());
    await waitFor(() => expect(document.activeElement).toBe(button('Cancelar')));
    await u.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(button('Escolher arquivo')));
    await toSending();
    act(() => puts.at(-1)?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    // Conferindo: Cancelar desliga e o foco fica nele.
    expect(document.activeElement).toBe(button('Cancelar'));
    const done = audioFor(text.variants[0]?.id ?? '');
    serverAudios.push(done);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: done } as ConfirmReply));
    await waitFor(() => expect(document.activeElement).toBe(button('Trocar')));
  });

  it('na falha o foco vai para "Tentar de novo"', async () => {
    renderStep3(oneVariant());
    await toSending();
    button('Cancelar').focus();
    act(() => puts[0]?.fail());
    await waitFor(() => expect(document.activeElement).toBe(button('Tentar de novo')));
  });

  it('2.1f: tentar de novo pelo teclado leva o foco a "Cancelar" e, falhando outra vez, de volta', async () => {
    renderStep3(oneVariant());
    await toSending();
    button('Cancelar').focus();
    act(() => puts[0]?.fail());
    await waitFor(() => expect(document.activeElement).toBe(button('Tentar de novo')));
    await user().keyboard('{Enter}');
    await waitFor(() => expect(starts).toHaveLength(2));
    expect(document.activeElement).toBe(button('Cancelar'));
    await act(async () => starts[1]?.fail());
    await waitFor(() => expect(document.activeElement).toBe(button('Tentar de novo')));
  });

  it('o leitor de tela não ouve cada 1%: o anúncio muda no máximo de 25 em 25', async () => {
    renderStep3(oneVariant());
    await toSending();
    const region = () => screen.getAllByRole('status').find((node) => node.textContent?.startsWith('Enviando'));
    const heard = new Set<string>();
    for (let percent = 1; percent <= 99; percent++) {
      act(() => puts[0]?.options.onProgress(percent));
      heard.add(region()?.textContent ?? '');
    }
    expect([...heard]).toEqual(['Enviando… 0%', 'Enviando… 25%', 'Enviando… 50%', 'Enviando… 75%']);
  });

  it('axe: sem áudio, enviando e pronto', async () => {
    const text = oneVariant();
    const { container } = renderStep3(text);
    expect(await axeViolations(container)).toEqual([]);
    await toSending();
    expect(await axeViolations(container)).toEqual([]);
    act(() => puts[0]?.ok());
    await waitFor(() => expect(confirms).toHaveLength(1));
    const done = audioFor(text.variants[0]?.id ?? '');
    serverAudios.push(done);
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: done } as ConfirmReply));
    await screen.findByText('0:36 · 1,2 MB');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('apagar variante com e sem áudio', () => {
  async function openDelete(withAudio: boolean) {
    const u = user();
    const text = savedText({
      title: 'Oliver Grant',
      variants: [
        { id: A, label: 'Sem contrações', audioFileId: null, fullTranslation: '', sentences: [] },
        { id: B, label: 'Com contrações', audioFileId: null, fullTranslation: '', sentences: [] },
      ],
    });
    serverAudios = withAudio ? [audioFor(B)] : [];
    renderStep3(text, 1);
    await flush();
    await u.click(tab('Com contrações'));
    await u.click(button(/^Apagar$/));
  }

  it('com áudio: cita o áudio', async () => {
    await openDelete(true);
    expect(screen.getByRole('alertdialog').textContent).toContain(
      'com as traduções, as notas e o áudio, saem do texto',
    );
  });

  it('sem áudio: não cita o áudio', async () => {
    await openDelete(false);
    const text = screen.getByRole('alertdialog').textContent ?? '';
    expect(text).toContain('com as traduções e as notas, saem do texto');
    expect(text).not.toContain('áudio');
  });
});

describe('arrastar e soltar', () => {
  const dropOn = (target: HTMLElement, files: File[]) => {
    const data = { types: ['Files'], files };
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: data });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  };

  it('soltar na área usa o primeiro arquivo', async () => {
    renderStep3(oneVariant());
    dropOn(screen.getByRole('group', { name: 'Área para soltar o áudio' }), [mp3('primeiro.mp3'), mp3('segundo.mp3')]);
    await waitFor(() => expect(reads).toHaveLength(1));
    expect(reads[0]?.input.name).toBe('primeiro.mp3');
  });

  it('soltar no cartão do áudio troca o áudio', async () => {
    const text = oneVariant();
    serverAudios = [audioFor(text.variants[0]?.id ?? '')];
    renderStep3(text);
    dropOn(screen.getByRole('group', { name: 'Áudio da variante' }), [mp3('novo.mp3')]);
    await waitFor(() => expect(reads).toHaveLength(1));
  });

  it('soltar fora da área não deixa o navegador abrir o arquivo', () => {
    renderStep3(oneVariant());
    const event = dropOn(document.body, [mp3()]);
    expect(event.defaultPrevented).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });
});
