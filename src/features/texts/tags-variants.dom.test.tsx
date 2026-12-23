import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';
import type { EditorSource } from './editor-model';
import type { SaveTextInput } from './schemas';

// Borda: a rede.
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
const server = await import('./texts.server');
const { TextEditor } = await import('./text-editor');

const send = vi.mocked(server.saveText);
let sent: SaveTextInput[];

function renderEditor(source: EditorSource, userTags: string[] = []) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextEditor source={source} userTags={userTags} crumb={<span>Textos</span>} />
    </QueryClientProvider>,
  );
}

const user = () => userEvent.setup();
const editExisting = () => ({ kind: 'edit', text: savedText() }) as const satisfies EditorSource;
const tagBox = () => screen.getByRole('textbox', { name: 'Tags' }) as HTMLInputElement;
const chips = () => screen.queryAllByRole('button', { name: /^Remover tag / }).map((b) => b.textContent);
const tabs = () =>
  within(screen.getByRole('group', { name: 'Variantes' }))
    .getAllByRole('button')
    .map((b) => b.textContent);
const pressedTab = () =>
  within(screen.getByRole('group', { name: 'Variantes' }))
    .getAllByRole('button')
    .find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent;
const lineTexts = () =>
  screen.queryAllByRole('button', { name: /^\d+ / }).map((b) => b.textContent?.replace(/^\d+/, ''));

beforeEach(() => {
  sent = [];
  send.mockImplementation(async ({ data }) => {
    sent.push(data as SaveTextInput);
    return { status: 'saved', text: echoSaved(data as SaveTextInput), timingsDiscarded: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('C-13: tags', () => {
  it('entram pelo botão Adicionar e por Enter, normalizadas, e o campo esvazia', async () => {
    const u = user();
    renderEditor(editExisting());
    await u.type(tagBox(), '#Minha Tag');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(chips()).toEqual(['#minha-tag']);
    expect(tagBox().value).toBe('');
    await u.type(tagBox(), 'iniciante{Enter}');
    expect(chips()).toEqual(['#minha-tag', '#iniciante']);
    expect(screen.getByText('2/10')).toBeTruthy();
  });

  it('Enter na tag não salva o texto', async () => {
    const u = user();
    renderEditor(editExisting());
    await u.type(tagBox(), 'casa{Enter}');
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Mudanças não salvas');
  });

  it('clicar numa tag já usada adiciona; ela some das sugestões; remover a devolve', async () => {
    const u = user();
    renderEditor(editExisting(), ['casa', 'familia']);
    await u.click(screen.getByRole('button', { name: 'Adicionar tag casa' }));
    expect(chips()).toEqual(['#casa']);
    expect(screen.queryByRole('button', { name: 'Adicionar tag casa' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Adicionar tag familia' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Remover tag casa' }));
    expect(chips()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Adicionar tag casa' })).toBeTruthy();
  });

  it('repetida não duplica; a 11ª não entra e avisa; o campo limita o tamanho', async () => {
    const u = user();
    renderEditor(editExisting());
    expect(tagBox().maxLength).toBe(30);
    await u.type(tagBox(), 'a{Enter}');
    await u.type(tagBox(), 'A{Enter}');
    expect(chips()).toEqual(['#a']);
    await u.type(tagBox(), 'b{Enter}c{Enter}d{Enter}e{Enter}f{Enter}g{Enter}h{Enter}i{Enter}j{Enter}');
    expect(chips()).toHaveLength(10);
    await u.type(tagBox(), 'k{Enter}');
    expect(chips()).toHaveLength(10);
    expect(screen.getByRole('alert').textContent).toBe('Use até 10 tags.');
    expect(tagBox().value).toBe('k');
  });

  it('C-07: a sugestão mantém o rascunho digitado e leva o foco ao campo', async () => {
    const u = user();
    renderEditor(editExisting(), ['casa', 'familia']);
    await u.type(tagBox(), 'via');
    await u.click(screen.getByRole('button', { name: 'Adicionar tag casa' }));
    expect(chips()).toEqual(['#casa']);
    expect(tagBox().value).toBe('via');
    expect(document.activeElement).toBe(tagBox());
  });

  it('C-07: com 10 tags a sugestão é recusada, com o rascunho mantido e o foco no campo', async () => {
    const u = user();
    renderEditor(editExisting(), ['casa']);
    await u.type(tagBox(), 'a{Enter}b{Enter}c{Enter}d{Enter}e{Enter}f{Enter}g{Enter}h{Enter}i{Enter}j{Enter}vi');
    await u.click(screen.getByRole('button', { name: 'Adicionar tag casa' }));
    expect(chips()).toHaveLength(10);
    expect(screen.getByRole('alert').textContent).toBe('Use até 10 tags.');
    expect(tagBox().value).toBe('vi');
    expect(document.activeElement).toBe(tagBox());
  });

  it('a tag digitada e não adicionada entra no Salvar', async () => {
    const u = user();
    renderEditor(editExisting());
    await u.type(tagBox(), 'pendente');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.tags).toEqual(['pendente']);
    await waitFor(() => expect(chips()).toEqual(['#pendente']));
    expect(tagBox().value).toBe('');
  });
});

describe('C-14: variantes', () => {
  async function openNew(u: ReturnType<typeof user>) {
    await u.click(screen.getByRole('button', { name: 'Nova variante' }));
    return screen.getByRole('dialog', { name: 'Nova variante' });
  }

  it('com uma variante só há "Nova variante": sem abas, renomear nem apagar (mínimo de 1)', () => {
    renderEditor(editExisting());
    expect(screen.getByRole('button', { name: 'Nova variante' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Variantes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Renomear' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Apagar' })).toBeNull();
  });

  it('criar por cópia: pede o nome da atual e da nova; a nova começa com as mesmas frases e vira a aberta', async () => {
    const u = user();
    renderEditor(editExisting());
    const dialog = await openNew(u);
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    expect(
      within(dialog)
        .getAllByRole('alert')
        .map((a) => a.textContent),
    ).toEqual(['Dê um nome à variante.', 'Dê um nome à variante.']);
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da variante atual' }), 'Sem contrações');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), 'Com contrações');
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(tabs()).toEqual(['Sem contrações', 'Com contrações']);
    expect(pressedTab()).toBe('Com contrações');
    expect(lineTexts()).toEqual(['I am Oliver.', 'I am a nurse.']);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Com contrações'));
  });

  it('criar vazia: a nova começa sem frases, pronta para colar o texto', async () => {
    const u = user();
    renderEditor(editExisting());
    const dialog = await openNew(u);
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da variante atual' }), 'A');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), 'B');
    await u.click(within(dialog).getByRole('checkbox', { name: 'Começar com uma cópia das frases e traduções' }));
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pressedTab()).toBe('B');
    expect(lineTexts()).toEqual([]);
    expect((screen.getByRole('textbox', { name: 'Texto completo' }) as HTMLTextAreaElement).value).toBe('');
  });

  it('nome repetido é recusado, sem contar maiúsculas', async () => {
    const u = user();
    renderEditor(editExisting());
    const dialog = await openNew(u);
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da variante atual' }), 'Lento');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), 'LENTO');
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    expect(within(dialog).getByRole('alert').textContent).toBe('Já existe uma variante com esse nome.');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  async function addNamed(u: ReturnType<typeof user>, name: string) {
    const dialog = await openNew(u);
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), name);
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }

  async function twoVariants(u: ReturnType<typeof user>) {
    const { container } = renderEditor(editExisting());
    const dialog = await openNew(u);
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da variante atual' }), 'Lenta');
    await u.type(within(dialog).getByRole('textbox', { name: 'Nome da nova variante' }), 'Rápida');
    await u.click(within(dialog).getByRole('button', { name: 'Criar variante' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    return container;
  }

  it('mudar uma variante não altera a outra, e o envio leva as duas (a cópia sem IDs)', async () => {
    const u = user();
    await twoVariants(u);
    // Edita a primeira frase da cópia ("Rápida").
    await u.click(screen.getAllByRole('button', { name: /^\d+ / })[0] as HTMLElement);
    await u.click(screen.getByRole('button', { name: 'Editar' }));
    const box = screen.getByRole('textbox', { name: 'Frase 1' });
    await u.clear(box);
    await u.type(box, 'I am Ana.{Enter}');
    expect(lineTexts()[0]).toBe('I am Ana.');
    await u.click(screen.getByRole('button', { name: 'Lenta' }));
    expect(lineTexts()).toEqual(['I am Oliver.', 'I am a nurse.']);
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const [first, second] = sent[0]?.variants ?? [];
    expect(first?.label).toBe('Lenta');
    expect(first?.sentences.map((s) => s.original)).toEqual(['I am Oliver.', 'I am a nurse.']);
    expect(first?.sentences.every((s) => s.id !== undefined)).toBe(true);
    expect(second?.label).toBe('Rápida');
    expect(second?.sentences.map((s) => s.original)).toEqual(['I am Ana.', 'I am a nurse.']);
    expect(second?.id).toBeUndefined();
    expect(second?.sentences.every((s) => s.id === undefined)).toBe(true);
  });

  it('renomear muda só a variante aberta', async () => {
    const u = user();
    await twoVariants(u);
    await u.click(screen.getByRole('button', { name: 'Renomear' }));
    const box = screen.getByRole('textbox', { name: 'Nome da variante' }) as HTMLInputElement;
    expect(box.value).toBe('Rápida');
    await u.clear(box);
    await u.type(box, 'Lenta');
    await u.click(screen.getByRole('button', { name: 'Renomear', description: '' }));
    expect(screen.getByRole('alert').textContent).toBe('Já existe uma variante com esse nome.');
    await u.clear(box);
    await u.type(box, 'Veloz{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(tabs()).toEqual(['Lenta', 'Veloz']);
    expect(pressedTab()).toBe('Veloz');
  });

  it('apagar pede confirmação com o número de frases; Cancelar não apaga; ao apagar a aberta, passa para a vizinha', async () => {
    const u = user();
    await twoVariants(u);
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText('Apagar “Rápida”?')).toBeTruthy();
    expect(
      within(dialog).getByText(
        'As 2 frases desta variante, com as traduções e as notas, saem do texto quando você salvar.',
      ),
    ).toBeTruthy();
    // O foco inicial é o botão seguro: um Enter logo ao abrir não pode apagar.
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancelar' })));
    await u.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(tabs()).toEqual(['Lenta', 'Rápida']);
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apagar variante' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByRole('group', { name: 'Variantes' })).toBeNull();
    expect(lineTexts()).toEqual(['I am Oliver.', 'I am a nurse.']);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nova variante' })));
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.variants.map((v) => v.label)).toEqual(['Lenta']);
  });

  it('máximo de 4: o botão Nova variante some na quarta', async () => {
    const u = user();
    await twoVariants(u);
    await addNamed(u, 'Terceira');
    await addNamed(u, 'Quarta');
    expect(tabs()).toEqual(['Lenta', 'Rápida', 'Terceira', 'Quarta']);
    expect(screen.queryByRole('button', { name: 'Nova variante' })).toBeNull();
  });

  it('nome da variante faltando no Salvar mostra o aviso e leva o foco à aba', async () => {
    const u = user();
    renderEditor({
      kind: 'edit',
      text: savedText({
        variants: [
          {
            id: newId(),
            label: 'Um',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              {
                id: newId(),
                original: 'One.',
                endsParagraph: true,
                translation: '',
                note: '',
                startMs: null,
                endMs: null,
              },
            ],
          },
          {
            id: newId(),
            label: ' ',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              {
                id: newId(),
                original: 'Two.',
                endsParagraph: true,
                translation: '',
                note: '',
                startMs: null,
                endMs: null,
              },
            ],
          },
        ],
      }),
    });
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual(['Dê um nome à variante.']);
    await waitFor(() => expect(document.activeElement?.id).toMatch(/^variant-tab-/));
  });

  it.each(['claro', 'escuro'])('axe sem violações com abas e diálogos, tema %s', async (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'escuro');
    const u = user();
    const container = await twoVariants(u);
    expect(await axeViolations(container)).toEqual([]);
    await u.click(screen.getByRole('button', { name: 'Nova variante' }));
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([]);
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await u.click(screen.getByRole('button', { name: 'Apagar' }));
    expect(await axeViolations(screen.getByRole('alertdialog'))).toEqual([]);
    document.documentElement.classList.remove('dark');
  });
});
