import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextAudio } from '@/domain/audio';
import type { TextDocument } from '@/domain/texts';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource, Step } from './editor-model';
import type { SaveTextInput } from './schemas';

// O título do mini-player é um link; aqui não há roteador, só interessa o que o motor faz.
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
type Held<I, R> = { input: I; reply: (value: R) => void; fail: () => void };
let saves: Held<SaveTextInput, SaveReply>[];
let confirms: Held<unknown, ConfirmReply>[];
let serverAudios: TextAudio[];
let rig: Rig;
let text: TextDocument;
let A: string;
let B: string;

const PEAKS = new Array(1000).fill(40);
const audioFor = (variantId: string): TextAudio => ({
  id: newId(),
  variantId,
  fileName: 'oliver-grant.mp3',
  sizeBytes: 1_258_291,
  durationMs: 36_000,
  peaks: PEAKS,
});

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

beforeEach(() => {
  saves = [];
  confirms = [];
  A = newId();
  B = newId();
  text = savedText({
    title: 'Oliver Grant',
    variants: [
      { id: A, label: 'Sem contrações', audioFileId: null, fullTranslation: '', sentences: [] },
      { id: B, label: 'Com contrações', audioFileId: null, fullTranslation: '', sentences: [] },
    ],
  });
  serverAudios = [audioFor(A), audioFor(B)];
  rig = createRig([audio(A, { title: 'Oliver Grant' }), audio(B, { title: 'Oliver Grant' })]);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  vi.mocked(audioServer.getTextAudios).mockImplementation(async () => [...serverAudios]);
  vi.mocked(reader.readAudio).mockResolvedValue({ durationMs: 40_000, peaks: PEAKS });
  vi.mocked(audioServer.startAudioUpload).mockResolvedValue({
    status: 'ok',
    audioFileId: newId(),
    upload: { url: 'http://storage.test/a', headers: {}, expiresAt: '2026-12-10T12:00:00.000Z' },
  });
  vi.mocked(transfer.putFile).mockResolvedValue(undefined);
  vi.mocked(audioServer.confirmAudioUpload).mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        confirms.push({ input: data, reply: resolve, fail: () => reject(new Error('rede')) });
      }),
  );
  save.mockImplementation(
    ({ data }) =>
      new Promise((resolve, reject) => {
        saves.push({ input: data as SaveTextInput, reply: resolve, fail: () => reject(new Error('rede')) });
      }),
  );
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.clearAllMocks();
});

function renderEditor(initial: Step) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['texts', 'audios', text.id], serverAudios);
  render(
    <QueryClientProvider client={queryClient}>
      <Harness source={{ kind: 'edit', text }} initial={initial} />
    </QueryClientProvider>,
  );
}

const snapshot = () => getPlayer()?.getSnapshot();
const tab = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });

async function startPlaying(id: string) {
  await act(async () => {
    getPlayer()?.play([id]);
    await settle();
    rig.element.loaded();
    rig.element.startPlayback();
    await settle();
  });
  expect(snapshot()?.status).toBe('playing');
}

async function replaceAudio() {
  const input = screen.getByLabelText('Arquivo de áudio') as HTMLInputElement;
  const file = new File(['x'], 'novo.mp3', { type: 'audio/mpeg' });
  Object.defineProperty(file, 'size', { value: 1_000_000 });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(confirms).toHaveLength(1));
}

describe('C-13: trocar o áudio', () => {
  it('toca durante o envio e para só quando o servidor confirma a troca', async () => {
    renderEditor(3);
    await startPlaying(A);
    await replaceAudio();
    expect(snapshot()?.status).toBe('playing');
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: audioFor(A) } as ConfirmReply));
    expect(snapshot()?.status).toBe('empty');
  });

  it('se a confirmação falha, o áudio antigo continua tocando', async () => {
    renderEditor(3);
    await startPlaying(A);
    await replaceAudio();
    await act(async () => confirms[0]?.fail());
    expect(snapshot()?.status).toBe('playing');
    expect(rig.element.paused).toBe(false);
  });

  it('trocar o áudio de outra variante não interrompe o que toca', async () => {
    const u = userEvent.setup({ applyAccept: false });
    renderEditor(3);
    await startPlaying(A);
    await u.click(tab('Com contrações'));
    await replaceAudio();
    await act(async () => confirms[0]?.reply({ status: 'ready', audio: audioFor(B) } as ConfirmReply));
    expect(snapshot()).toMatchObject({ status: 'playing', variantId: A });
  });
});

describe('C-13: apagar variante e mudar o título', () => {
  async function deleteTabA() {
    const u = userEvent.setup({ applyAccept: false });
    renderEditor(1);
    await startPlaying(A);
    await u.click(tab('Sem contrações'));
    await u.click(screen.getByRole('button', { name: /^Apagar$/ }));
    await u.click(screen.getByRole('button', { name: 'Apagar variante' }));
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(saves).toHaveLength(1));
    return saves[0] as (typeof saves)[number];
  }

  it('o áudio da variante apagada para só depois do Salvar responder', async () => {
    const pending = await deleteTabA();
    expect(snapshot()?.status).toBe('playing');
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    expect(snapshot()?.status).toBe('empty');
  });

  it('se o Salvar falha, a variante apagada não leva o áudio e ele segue tocando', async () => {
    const pending = await deleteTabA();
    await act(async () => pending.fail());
    expect(snapshot()?.status).toBe('playing');
  });

  it('apagar outra variante deixa a que toca em paz', async () => {
    const u = userEvent.setup({ applyAccept: false });
    renderEditor(1);
    await startPlaying(A);
    await u.click(tab('Com contrações'));
    await u.click(screen.getByRole('button', { name: /^Apagar$/ }));
    await u.click(screen.getByRole('button', { name: 'Apagar variante' }));
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(saves).toHaveLength(1));
    const pending = saves[0] as (typeof saves)[number];
    await act(async () => pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] }));
    expect(snapshot()).toMatchObject({ status: 'playing', variantId: A });
  });

  it('mudar o título e salvar atualiza o título no player sem parar o áudio', async () => {
    const u = userEvent.setup({ applyAccept: false });
    renderEditor(1);
    await startPlaying(A);
    expect(snapshot()?.current?.title).toBe('Oliver Grant');
    await u.type(screen.getByRole('textbox', { name: 'Título' }), '!');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(saves).toHaveLength(1));
    const pending = saves[0] as (typeof saves)[number];
    rig.catalog.set(A, audio(A, { title: 'Oliver Grant!' }));
    await act(async () => {
      pending.reply({ status: 'saved', text: echoSaved(pending.input), timingsDiscarded: [] });
      await settle();
    });
    await waitFor(() => expect(snapshot()?.current?.title).toBe('Oliver Grant!'));
    expect(snapshot()?.status).toBe('playing');
  });
});
