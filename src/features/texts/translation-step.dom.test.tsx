import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource, Step } from './editor-model';
import type { SaveTextInput } from './schemas';

// Conta quantas vezes uma linha do passo 2 é desenhada: o `cn` da casca da linha roda uma vez por desenho.
const rowRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/shared/lib/utils', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/lib/utils')>();
  return {
    ...original,
    cn: (...inputs: Parameters<typeof original.cn>) => {
      if (typeof inputs[0] === 'string' && inputs[0].includes('focus-within:border-muted-foreground'))
        rowRenders.count += 1;
      return original.cn(...inputs);
    },
  };
});
// Borda: a rede.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');
const send = vi.mocked(server.saveText);

type Reply =
  | { status: 'saved'; text: TextDocument; timingsDiscarded: string[] }
  | { status: 'conflict'; currentRevision: number };
type Call = { input: SaveTextInput; reply: (reply?: Reply) => void; fail: () => void };
let calls: Call[];
let setStepOutside: (step: Step) => void;
let stepChanges: Step[];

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

// Faz o papel da rota: o passo mora fora do editor.
function Harness({ source, initial = 1 }: { source: EditorSource; initial?: Step }) {
  const [step, setStep] = useState<Step>(initial);
  setStepOutside = setStep;
  return (
    <TextEditor
      source={source}
      userTags={[]}
      crumb={<span>Textos</span>}
      step={step}
      onSaved={(_, options) => {
        if (options.next !== null) setStep(options.next);
      }}
      onStepChange={(next) => {
        stepChanges.push(next);
        setStep(next);
      }}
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

const SENTENCES = [
  ['I am Oliver.', false],
  ['I am a nurse.', true],
  ['She is Emma.', false],
  ['She is a student.', true],
] as const;

function textWith(overrides: Partial<TextDocument['variants'][number]> = {}, extra: Partial<TextDocument> = {}) {
  return savedText({
    title: 'Oliver Grant',
    variants: [
      {
        id: newId(),
        label: '',
        audioFileId: null,
        fullTranslation: '',
        sentences: SENTENCES.map(([original, endsParagraph]) => ({
          id: newId(),
          original,
          endsParagraph,
          translation: '',
          note: '',
          startMs: null,
          endMs: null,
        })),
        ...overrides,
      },
    ],
    ...extra,
  });
}

function variantOf(text: TextDocument, index: number) {
  const variant = text.variants[index];
  if (variant === undefined) throw new Error('fixture sem variante');
  return variant;
}
function sentenceOf(text: TextDocument, variant: number, index: number) {
  const item = variantOf(text, variant).sentences[index];
  if (item === undefined) throw new Error('fixture sem frase');
  return item;
}

const edit = (text: TextDocument): EditorSource => ({ kind: 'edit', text });
const NEW_SOURCE: EditorSource = { kind: 'new', id: newId(), language: 'en', translationLanguage: 'pt-BR' };

const user = () => userEvent.setup();
const title = () => screen.getByRole('textbox', { name: 'Título' }) as HTMLInputElement;
const tr = (n: number) => screen.getByRole('textbox', { name: `Tradução da frase ${n}` }) as HTMLTextAreaElement;
const noteField = (n: number) => screen.getByRole('textbox', { name: `Nota da frase ${n}` }) as HTMLTextAreaElement;
const full = () => screen.getByRole('textbox', { name: 'Tradução completa' }) as HTMLTextAreaElement;
const stepButton = (n: 1 | 2) =>
  screen.getByRole('button', { name: n === 1 ? /^Texto e frases/ : /^Traduções e notas/ });
const save = () => screen.getByRole('button', { name: 'Salvar' });
const next = () => screen.getByRole('button', { name: /Próximo: traduções/ });
const status = () => document.querySelector('footer [role=status]')?.textContent;
const onStep2 = () => stepButton(2).getAttribute('aria-current') === 'step';

beforeEach(() => {
  calls = [];
  stepChanges = [];
  stubSend();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-06: os dois passos são um documento só', () => {
  it('passo 1 alterado, passo 2 alterado e um só Salvar grava os dois', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    await u.type(title(), ' II');
    await u.click(stepButton(2));
    expect(onStep2()).toBe(true);
    await u.type(tr(1), 'Eu sou Oliver.');
    await u.click(stepButton(1));
    expect(title().value).toBe('Oliver Grant II');
    expect(status()).toBe('Mudanças não salvas');
    // Nada perguntou, nada foi salvo na troca.
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls).toHaveLength(0);
    await u.click(save());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.input.title).toBe('Oliver Grant II');
    expect(calls[0]?.input.variants[0]?.sentences[0]?.translation).toBe('Eu sou Oliver.');
  });

  it('trocar o passo por fora (voltar e avançar do histórico) mantém o digitado e a variante escolhida', async () => {
    const u = user();
    const text = textWith();
    const second = {
      id: newId(),
      label: 'B',
      fullTranslation: '',
      audioFileId: null,
      sentences: [
        {
          id: newId(),
          original: 'Only one.',
          endsParagraph: true,
          translation: '',
          note: '',
          startMs: null,
          endMs: null,
        },
      ],
    };
    renderEditor(edit({ ...text, variants: [{ ...variantOf(text, 0), label: 'A' }, second] }));
    await u.click(screen.getByRole('button', { name: 'B' }));
    await u.type(title(), '!');
    act(() => setStepOutside(2));
    // A variante escolhida vale nos dois passos.
    expect(within(screen.getByRole('list', { name: 'Frases' })).getAllByRole('listitem')).toHaveLength(1);
    await u.type(tr(1), 'Só uma.');
    act(() => setStepOutside(1));
    expect(title().value).toBe('Oliver Grant!');
    act(() => setStepOutside(2));
    expect(tr(1).value).toBe('Só uma.');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('o passo 2 fica desligado até o primeiro Salvar', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    expect((stepButton(2) as HTMLButtonElement).disabled).toBe(true);
    await u.type(title(), 'Novo');
    await u.click(save());
    calls[0]?.reply();
    await waitFor(() => expect((stepButton(2) as HTMLButtonElement).disabled).toBe(false));
  });
});

describe('C-07: "Próximo: traduções"', () => {
  it('salva e só avança depois que gravou', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    await u.type(title(), 'Novo');
    await u.click(next());
    expect(calls).toHaveLength(1);
    // Enquanto a resposta não chega, continua no passo 1.
    expect(onStep2()).toBe(false);
    calls[0]?.reply();
    await waitFor(() => expect(onStep2()).toBe(true));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Novo');
  });

  it('com falha de rede fica no passo 1', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    await u.type(title(), 'Novo');
    await u.click(next());
    calls[0]?.fail();
    await waitFor(() => expect(status()).toBe('Não foi possível salvar'));
    expect(onStep2()).toBe(false);
    expect(stepChanges).toEqual([]);
  });

  it('com conflito fica no passo 1 e mostra o aviso', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    await u.type(title(), '!');
    await u.click(next());
    calls[0]?.reply({ status: 'conflict', currentRevision: 9 });
    expect((await screen.findByRole('alert')).textContent).toContain('Este texto foi salvo em outra aba.');
    expect(onStep2()).toBe(false);
  });

  it('sem título fica no passo 1 e leva o foco ao título', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    await u.click(next());
    expect(calls).toHaveLength(0);
    await waitFor(() => expect(document.activeElement).toBe(title()));
    expect(onStep2()).toBe(false);
  });

  it('texto não dividido fica no passo 1 com a mensagem da 1.2', async () => {
    const u = user();
    renderEditor(NEW_SOURCE);
    await u.type(title(), 'Novo');
    await u.click(screen.getByRole('textbox', { name: 'Texto completo' }));
    await u.paste('Hello there. How are you?');
    await u.click(next());
    expect(calls).toHaveLength(0);
    expect((await screen.findByRole('alert')).textContent).toBe('Divida o texto em frases antes de salvar.');
    expect(onStep2()).toBe(false);
  });

  it('sem mudanças só avança, sem salvar', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    await u.click(next());
    expect(calls).toHaveLength(0);
    expect(onStep2()).toBe(true);
  });

  it('a barra também recusa o passo 2 com texto não dividido (e o pedido do histórico volta ao passo 1)', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    await u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    await u.type(screen.getByRole('textbox', { name: 'Texto completo' }), ' Mais uma.');
    await u.click(stepButton(2));
    expect((await screen.findByRole('alert')).textContent).toBe('Divida o texto em frases antes de salvar.');
    expect(onStep2()).toBe(false);
    act(() => setStepOutside(2));
    await waitFor(() => expect(onStep2()).toBe(false));
    expect(stepChanges.at(-1)).toBe(1);
  });
});

describe('C-09: Salvar com erro no outro passo leva ao campo certo', () => {
  it('tradução longa: do passo 1 vai ao passo 2, à frase e ao campo', async () => {
    const u = user();
    renderEditor(edit(textWith()), 2);
    fireEvent.change(tr(3), { target: { value: 'x'.repeat(2001) } });
    await u.click(stepButton(1));
    await u.click(save());
    expect(calls).toHaveLength(0);
    await waitFor(() => expect(document.activeElement).toBe(tr(3)));
    expect(onStep2()).toBe(true);
    expect(tr(3).getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('A tradução passa de 2.000 caracteres (2.001).');
    // Digitar tira a mensagem.
    await u.type(tr(3), 'y');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('nota longa e tradução completa longa', async () => {
    const u = user();
    renderEditor(
      edit(
        textWith({
          sentences: [
            {
              id: newId(),
              original: 'One.',
              endsParagraph: true,
              translation: '',
              note: 'n',
              startMs: null,
              endMs: null,
            },
          ],
        }),
      ),
      2,
    );
    fireEvent.change(noteField(1), { target: { value: 'n'.repeat(2001) } });
    await u.click(stepButton(1));
    await u.click(save());
    await waitFor(() => expect(document.activeElement).toBe(noteField(1)));
    expect(screen.getByRole('alert').textContent).toBe('A nota passa de 2.000 caracteres (2.001).');
    fireEvent.change(noteField(1), { target: { value: 'ok' } });
    fireEvent.change(full(), { target: { value: 'f'.repeat(30_001) } });
    await u.click(stepButton(1));
    await u.click(save());
    await waitFor(() => expect(document.activeElement).toBe(full()));
    expect(screen.getByRole('alert').textContent).toBe('A tradução completa passa de 30.000 caracteres (30.001).');
  });

  it('a variante com o erro passa a ser a aberta', async () => {
    const u = user();
    const text = textWith();
    const second = {
      id: newId(),
      label: 'B',
      fullTranslation: '',
      audioFileId: null,
      sentences: [
        {
          id: newId(),
          original: 'Only one.',
          endsParagraph: true,
          translation: '',
          note: '',
          startMs: null,
          endMs: null,
        },
      ],
    };
    renderEditor(edit({ ...text, variants: [{ ...variantOf(text, 0), label: 'A' }, second] }), 2);
    await u.click(screen.getByRole('button', { name: /^B\s*\d/ }));
    fireEvent.change(tr(1), { target: { value: 'x'.repeat(2001) } });
    await u.click(screen.getByRole('button', { name: /^A\s*\d/ }));
    await u.click(save());
    await waitFor(() => expect(tr(1).value).toBe('x'.repeat(2001)));
    expect(screen.getByRole('button', { name: /^B\s*\d/ }).getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(tr(1));
  });

  it('erro do passo 1 vista do passo 2: volta ao passo 1 e foca o título', async () => {
    const u = user();
    renderEditor(edit(textWith()), 1);
    await u.clear(title());
    await u.click(stepButton(2));
    await u.type(tr(1), 'Oi');
    await u.click(save());
    await waitFor(() => expect(onStep2()).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(title()));
  });
});

describe('C-10: teclado e foco', () => {
  it('Enter vai à próxima frase e Shift+Enter à anterior, sem quebrar a linha', async () => {
    const u = user();
    renderEditor(edit(textWith()), 2);
    await u.click(tr(1));
    await u.type(tr(1), 'Um{Enter}');
    expect(document.activeElement).toBe(tr(2));
    await u.keyboard('Dois{Shift>}{Enter}{/Shift}');
    expect(document.activeElement).toBe(tr(1));
    expect(tr(1).value).toBe('Um');
    expect(tr(2).value).toBe('Dois');
  });

  it('Enter na última frase e Shift+Enter na primeira ficam onde estão', async () => {
    const u = user();
    renderEditor(edit(textWith()), 2);
    await u.click(tr(4));
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(tr(4));
    await u.click(tr(1));
    await u.keyboard('{Shift>}{Enter}{/Shift}');
    expect(document.activeElement).toBe(tr(1));
  });

  it('a tradução cola em uma linha só', () => {
    renderEditor(edit(textWith()), 2);
    fireEvent.change(tr(1), { target: { value: 'um\ndois\r\n tres' } });
    expect(tr(1).value).toBe('um dois tres');
  });

  it('"Próxima sem tradução" segue da última frase visitada e volta ao começo no fim', async () => {
    const u = user();
    const text = textWith();
    sentenceOf(text, 0, 0).translation = 'feita';
    sentenceOf(text, 0, 2).translation = 'feita';
    renderEditor(edit(text), 2);
    const button = () => screen.getByRole('button', { name: 'Próxima sem tradução' });
    await u.click(button());
    expect(document.activeElement).toBe(tr(2));
    await u.click(button());
    expect(document.activeElement).toBe(tr(4));
    await u.click(button());
    expect(document.activeElement).toBe(tr(2));
    // Visitar uma frase muda o ponto de partida.
    await u.click(tr(3));
    await u.click(button());
    expect(document.activeElement).toBe(tr(4));
  });

  it('nota: abre com o foco, Enter quebra a linha, esvaziada some ao sair e o botão volta', async () => {
    const u = user();
    renderEditor(edit(textWith()), 2);
    await u.click(screen.getAllByRole('button', { name: 'Adicionar nota' })[0] as HTMLElement);
    expect(document.activeElement).toBe(noteField(1));
    await u.keyboard('linha 1{Enter}linha 2');
    expect(noteField(1).value).toBe('linha 1\nlinha 2');
    expect(document.activeElement).toBe(noteField(1));
    // Esvazia (só espaços conta como vazio) e sai do campo.
    await u.clear(noteField(1));
    await u.keyboard('   ');
    await u.click(tr(2));
    expect(screen.queryByRole('textbox', { name: 'Nota da frase 1' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Adicionar nota' })).toHaveLength(4);
    expect(document.activeElement).toBe(tr(2));
  });

  it('o foco não se perde ao trocar de passo por "Próximo"', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    await u.type(title(), '!');
    await u.click(next());
    calls[0]?.reply();
    await waitFor(() => expect(onStep2()).toBe(true));
    expect(document.activeElement).toBe(stepButton(2));
  });

  it('o campo da tradução tem o idioma da tradução e a frase, o do texto', () => {
    renderEditor(edit(textWith()), 2);
    expect(tr(1).getAttribute('lang')).toBe('pt-BR');
    expect(screen.getByText('I am Oliver.').getAttribute('lang')).toBe('en');
  });
});

describe('C-14: contagens e estados', () => {
  it('conta por variante nas abas e no quadro; a barra soma todas', async () => {
    const u = user();
    const text = textWith();
    variantOf(text, 0).label = 'A';
    sentenceOf(text, 0, 0).translation = 'feita';
    text.variants.push({
      id: newId(),
      label: 'B',
      audioFileId: null,
      fullTranslation: '',
      sentences: [
        {
          id: newId(),
          original: 'Only one.',
          endsParagraph: true,
          translation: 'Só.',
          note: '',
          startMs: null,
          endMs: null,
        },
      ],
    });
    renderEditor(edit(text), 2);
    expect(stepButton(2).textContent).toContain('2/5 traduzidas');
    expect(stepButton(1).textContent).toContain('5 frases');
    expect(screen.getByRole('button', { name: /^A\s*1\/4/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^B\s*1\/1/ })).toBeTruthy();
    expect(screen.getByText(/frases traduzidas/).parentElement?.textContent).toBe('1/ 4 frases traduzidas');
    expect(screen.getByText('Faltam 3')).toBeTruthy();
    await u.type(tr(2), 'Eu sou enfermeira.');
    expect(screen.getByText('Faltam 2')).toBeTruthy();
    expect(stepButton(2).textContent).toContain('3/5 traduzidas');
  });

  it('variante sem frases mostra o convite e leva ao passo 1', async () => {
    const u = user();
    renderEditor(edit(textWith({ sentences: [] })), 2);
    expect(screen.getByText('Esta variante ainda não tem frases')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Próxima sem tradução' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Ir para o passo 1' }));
    expect(onStep2()).toBe(false);
  });

  it('tudo traduzido: sem "Próxima sem tradução"', () => {
    const text = textWith();
    for (const item of text.variants[0]?.sentences ?? []) item.translation = 'ok';
    renderEditor(edit(text), 2);
    expect(screen.getByText('Tudo traduzido')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Próxima sem tradução' })).toBeNull();
  });
});

const PT = 'Eu sou Oliver. Eu sou enfermeira.\n\nEla é Emma. Ela é estudante.';
const distributeButton = () => screen.getByRole('button', { name: 'Distribuir nas frases vazias' });
const marks = () => screen.queryAllByText('sugerida · confira');
const notice = () => screen.queryAllByRole('status').find((el) => el.closest('footer') === null);

async function distributed(text = textWith({ fullTranslation: PT })) {
  const u = user();
  renderEditor(edit(text), 2);
  await u.click(distributeButton());
  return u;
}

describe('C-11: distribuir, editar uma sugerida, desfazer e salvar', () => {
  it('preenche as frases vazias, marca como sugeridas e avisa', async () => {
    await distributed();
    expect([1, 2, 3, 4].map((n) => tr(n).value)).toEqual([
      'Eu sou Oliver.',
      'Eu sou enfermeira.',
      'Ela é Emma.',
      'Ela é estudante.',
    ]);
    expect(marks()).toHaveLength(4);
    expect(notice()?.textContent).toContain('4 frases preenchidas. Revise antes de salvar.');
    expect(status()).toBe('Mudanças não salvas');
    expect(stepButton(2).textContent).toContain('4/4 traduzidas');
  });

  it('só preenche frase vazia; a já traduzida fica e ocupa o lugar no alinhamento', async () => {
    const text = textWith({ fullTranslation: PT });
    sentenceOf(text, 0, 1).translation = 'minha';
    await distributed(text);
    expect(tr(2).value).toBe('minha');
    expect(tr(3).value).toBe('Ela é Emma.');
    expect(marks()).toHaveLength(3);
    expect(notice()?.textContent).toContain('3 frases preenchidas');
  });

  it('editar uma sugerida tira só a marca dela; Desfazer esvazia só as que ainda estão marcadas', async () => {
    const u = await distributed();
    await u.type(tr(2), '!');
    expect(marks()).toHaveLength(3);
    await u.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect([1, 2, 3, 4].map((n) => tr(n).value)).toEqual(['', 'Eu sou enfermeira.!', '', '']);
    expect(marks()).toHaveLength(0);
    expect(notice()).toBeUndefined();
    // O botão que tinha o foco sumiu: o foco volta a "Distribuir".
    expect(document.activeElement).toBe(distributeButton());
  });

  it('salvar tira as marcas e o aviso; se falhar, as marcas ficam', async () => {
    const u = await distributed();
    await u.click(save());
    calls[0]?.fail();
    await waitFor(() => expect(status()).toBe('Não foi possível salvar'));
    expect(marks()).toHaveLength(4);
    expect(notice()).toBeDefined();
    await u.click(save());
    calls[1]?.reply();
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect(marks()).toHaveLength(0);
    expect(notice()).toBeUndefined();
    expect(calls[1]?.input.variants[0]?.sentences.map((item) => item.translation)).toEqual([
      'Eu sou Oliver.',
      'Eu sou enfermeira.',
      'Ela é Emma.',
      'Ela é estudante.',
    ]);
  });

  it('sugestão feita com o envio no ar continua marcada quando a resposta chega', async () => {
    const u = await distributed();
    await u.click(save());
    expect(calls).toHaveLength(1);
    // Com a primeira chamada pendente: desfaz, troca a tradução completa e distribui de novo.
    await u.click(screen.getByRole('button', { name: 'Desfazer' }));
    const full = screen.getByRole('textbox', { name: 'Tradução completa' });
    await u.clear(full);
    await u.type(full, 'Outra um. Outra dois.\n\nOutra três. Outra quatro.');
    await u.click(distributeButton());
    expect(marks()).toHaveLength(4);
    calls[0]?.reply();
    await waitFor(() => expect(status()).toBe('Mudanças não salvas'));
    expect(marks()).toHaveLength(4);
    expect([1, 2, 3, 4].map((n) => tr(n).value)).toEqual(['Outra um.', 'Outra dois.', 'Outra três.', 'Outra quatro.']);
  });

  it('parágrafo que não bate fica de fora e é dito; os outros são preenchidos', async () => {
    await distributed(textWith({ fullTranslation: 'Um. Dois. Três.\n\nEla é Emma. Ela é estudante.' }));
    expect(tr(1).value).toBe('');
    expect(tr(3).value).toBe('Ela é Emma.');
    expect(notice()?.textContent).toContain('2 frases preenchidas. Revise antes de salvar.');
    expect(notice()?.textContent).toContain('Parágrafo 1 ficou de fora: tem 2 frases no texto e 3 na tradução.');
  });

  it('lista até 3 parágrafos de fora e resume o resto', async () => {
    const sentences = Array.from({ length: 10 }, (_, index) => ({
      id: newId(),
      original: `S${index + 1}.`,
      endsParagraph: index % 2 === 1,
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    }));
    const lines = Array.from({ length: 5 }, (_, index) => `T${index + 1}.`).join('\n');
    await distributed(textWith({ sentences, fullTranslation: lines }));
    const text = notice()?.textContent ?? '';
    expect(text).toContain('Nada foi preenchido.');
    expect(text).toContain('Parágrafo 3 ficou de fora');
    expect(text).not.toContain('Parágrafo 4 ficou de fora');
    expect(text).toContain('e mais 2 parágrafos');
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
  });

  it('não deu para distribuir: não preenche nada e diz os números', async () => {
    await distributed(textWith({ fullTranslation: 'Só uma. E outra. E mais uma.' }));
    expect(marks()).toHaveLength(0);
    expect([1, 2, 3, 4].every((n) => tr(n).value === '')).toBe(true);
    expect(notice()?.textContent).toContain('Nada foi preenchido. O texto tem 4 frases e a tradução tem 3.');
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
  });

  it('trocar de variante fecha o aviso e mantém as marcas', async () => {
    const text = textWith({ fullTranslation: PT });
    text.variants[0] = { ...variantOf(text, 0), label: 'A' };
    text.variants.push({
      id: newId(),
      label: 'B',
      audioFileId: null,
      fullTranslation: '',
      sentences: [
        {
          id: newId(),
          original: 'Only one.',
          endsParagraph: true,
          translation: '',
          note: '',
          startMs: null,
          endMs: null,
        },
      ],
    });
    const u = await distributed(text);
    await u.click(screen.getByRole('button', { name: /^B\s*\d/ }));
    expect(notice()).toBeUndefined();
    await u.click(screen.getByRole('button', { name: /^A\s*\d/ }));
    expect(notice()).toBeUndefined();
    expect(marks()).toHaveLength(4);
  });

  it('trocar de passo mantém as marcas', async () => {
    const u = await distributed();
    await u.click(stepButton(1));
    await u.click(stepButton(2));
    expect(marks()).toHaveLength(4);
    expect(notice()).toBeUndefined();
  });

  it('fica desligado sem tradução completa ou com tudo traduzido, e diz por quê', () => {
    renderEditor(edit(textWith()), 2);
    expect((distributeButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(full(), { target: { value: PT } });
    expect((distributeButton() as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    const done = textWith({ fullTranslation: PT });
    for (const item of variantOf(done, 0).sentences) item.translation = 'ok';
    renderEditor(edit(done), 2);
    expect((distributeButton() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Todas as frases já têm tradução.')).toBeTruthy();
  });

  it('o aviso passa no axe', async () => {
    const { container } = renderEditor(edit(textWith({ fullTranslation: PT })), 2);
    await user().click(distributeButton());
    expect(notice()).toBeDefined();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('C-12: passo 1 com traduções', () => {
  const withExtras = () => {
    const text = textWith({ fullTranslation: PT });
    sentenceOf(text, 0, 0).translation = 'Eu sou Oliver.';
    sentenceOf(text, 0, 1).translation = 'Eu sou enfermeira.';
    sentenceOf(text, 0, 3).note = 'uma nota';
    return text;
  };
  const openFull = (u: ReturnType<typeof user>) =>
    u.click(screen.getByRole('button', { name: 'Editar texto completo' }));
  const divideAgain = () => screen.getByRole('button', { name: 'Dividir de novo' });

  it('"Dividir de novo" confirma com a quantidade de frases que perdem tradução ou nota', async () => {
    const u = user();
    renderEditor(edit(withExtras()));
    await openFull(u);
    await u.click(divideAgain());
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain(
      'As frases serão refeitas, e as traduções e notas de 3 frases serão perdidas. A tradução completa continua.',
    );
    await u.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await u.click(stepButton(2));
    expect(tr(1).value).toBe('Eu sou Oliver.');
    await u.click(stepButton(1));
    await u.click(divideAgain());
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Dividir de novo' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await u.click(save());
    const sent = calls[0]?.input.variants[0];
    expect(sent?.sentences.map((item) => [item.translation, item.note])).toEqual([
      ['', ''],
      ['', ''],
      ['', ''],
      ['', ''],
    ]);
    expect(sent?.fullTranslation).toBe(PT);
  });

  it('sem tradução nem nota não pergunta', async () => {
    const u = user();
    renderEditor(edit(textWith({ fullTranslation: PT })));
    await openFull(u);
    await u.click(divideAgain());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Editar texto completo' })).toBeTruthy();
  });

  it('a variante por cópia leva traduções, notas e tradução completa; mudar uma não altera a outra', async () => {
    const u = user();
    renderEditor(edit(withExtras()));
    await u.click(document.getElementById('variant-new') as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da variante atual' }), 'A');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), 'B');
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    await u.click(stepButton(2));
    expect([1, 2, 3, 4].map((n) => tr(n).value)).toEqual(['Eu sou Oliver.', 'Eu sou enfermeira.', '', '']);
    expect(noteField(4).value).toBe('uma nota');
    expect(full().value).toBe(PT);
    await u.type(tr(1), ' (B)');
    await u.type(noteField(4), ' (B)');
    await u.type(full(), ' (B)');
    await u.click(screen.getByRole('button', { name: /^A\s*\d/ }));
    expect(tr(1).value).toBe('Eu sou Oliver.');
    expect(noteField(4).value).toBe('uma nota');
    expect(full().value).toBe(PT);
  });

  it('o aviso de idioma só aparece com tradução escrita e idioma diferente do salvo', async () => {
    const u = user();
    renderEditor(edit(textWith()));
    const warning = () => screen.queryByText('As traduções já escritas continuam como estão.');
    const pick = async (name: string) => {
      await u.click(screen.getByRole('combobox', { name: 'Tradução para' }));
      await u.click(await screen.findByRole('option', { name }));
    };
    // Sem tradução escrita, trocar o idioma não avisa.
    await pick('Francês');
    expect(warning()).toBeNull();
    await pick('Português');
    await u.click(stepButton(2));
    await u.type(tr(1), 'Oi');
    await u.click(stepButton(1));
    // Com tradução, mas no idioma salvo: sem aviso (é o caso de abrir qualquer texto traduzido).
    expect(warning()).toBeNull();
    await pick('Francês');
    expect(warning()).not.toBeNull();
    await pick('Português');
    expect(warning()).toBeNull();
    await pick('Francês');
    expect(warning()).not.toBeNull();
    // Salvar passa o idioma novo a ser o salvo.
    await u.click(save());
    calls[0]?.reply();
    await waitFor(() => expect(status()).toBe('Salvo'));
    expect(warning()).toBeNull();
  });
});

describe('C-15: 500 frases', () => {
  it('digitar numa frase não redesenha as outras', async () => {
    const sentences = Array.from({ length: 500 }, (_, index) => ({
      id: newId(),
      original: `Sentence number ${index + 1}.`,
      endsParagraph: index % 5 === 4,
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    }));
    renderEditor(edit(textWith({ sentences })), 2);
    const field = tr(250);
    await userEvent.setup().click(field);
    rowRenders.count = 0;
    await userEvent.setup().keyboard('abc');
    expect(field.value).toBe('abc');
    // Uma linha por letra: só a que recebeu a tecla.
    expect(rowRenders.count).toBe(3);
  });
});

describe('acessibilidade', () => {
  it('o passo 2 não tem violações no axe', async () => {
    const text = textWith();
    sentenceOf(text, 0, 0).note = 'uma nota';
    const { container } = renderEditor(edit(text), 2);
    expect(await axeViolations(container)).toEqual([]);
  });
});
