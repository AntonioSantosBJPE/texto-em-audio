import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { resetWordQueue } from '@/shared/words/word-queue';
import type { DictionaryWord } from './word-list';
import { dictionary, renderWords, USER_ID, word } from './words-test-utils';

// Aqui a entrega resolve e o servidor passa a devolver o dicionário reagrupado: o que vale é a tela depois da releitura.

const server = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getTextWords: vi.fn(),
  getWordDetail: vi.fn(),
  getWordSentences: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('@/shared/words/words.server', () => server);

const be = word('be', { status: 'known', texts: 20, sentences: 214 });
const am = word('am', { status: 'known', baseTerm: 'be' });
const happy = word('happy', { status: 'learning', texts: 3, sentences: 5 });
const uncle = word('uncle', { texts: 2, sentences: 3 });
const before = [be, am, happy, uncle];
// Os 22 textos da base só existem na resposta do servidor: é o sinal de que a releitura chegou.
const grouped = [
  { ...be, texts: 22, sentences: 217 },
  am,
  happy,
  { ...uncle, status: 'known', baseTerm: 'be' } as const,
];
const ungrouped = [{ ...be, texts: 19 }, { ...am, baseTerm: null }, happy, uncle];
const moved = [
  { ...be, texts: 19 },
  { ...am, status: 'learning', baseTerm: 'happy' } as const,
  { ...happy, texts: 4 },
  uncle,
];

let onServer: DictionaryWord[] = before;
let afterDelivery: DictionaryWord[] = before;

const list = () => screen.getByRole('region', { name: 'Lista de palavras' });
const row = (term: string) => document.getElementById(`word-row-${term}`);
const terms = () =>
  within(list())
    .queryAllByRole('link')
    .map((link) => link.id.replace('word-row-', ''))
    .filter((id) => id !== '');
const reread = (term: string, texts: number) =>
  waitFor(() => expect(row(term)?.textContent).toContain(`${texts} textos`));
const detail = () => screen.getByRole('article');

async function groupInto(user: ReturnType<typeof userEvent.setup>, base: string) {
  await user.click(within(detail()).getByRole('button', { name: 'Agrupar com…' }));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByRole('textbox'), base);
  await user.click(await within(dialog).findByRole('button', { name: new RegExp(`^${base}`) }));
}

beforeEach(() => {
  onServer = before;
  server.getDictionary.mockImplementation(() => Promise.resolve(dictionary(onServer)));
  server.getWordDetail.mockResolvedValue({ status: 'not-found' });
  server.getWordSentences.mockResolvedValue({ total: 0, items: [] });
  server.applyWordOp.mockImplementation(() => {
    onServer = afterDelivery;
    return Promise.resolve({ status: 'applied' });
  });
});
afterEach(() => {
  cleanup();
  startWordDelivery(USER_ID)();
  resetWordQueue();
  localStorage.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('Palavras depois de reagrupar, com a releitura do servidor', () => {
  it('a palavra aberta que vira forma continua na tela, e a lista marca a base dela', async () => {
    afterDelivery = grouped;
    const user = userEvent.setup();
    const { router } = await renderWords('/palavras/uncle');
    await groupInto(user, 'be');
    await reread('be', 22);
    expect(router.state.location.pathname).toBe('/palavras/uncle');
    expect(within(detail()).getByRole('heading', { name: 'uncle' })).toBeTruthy();
    expect(within(detail()).getByText(/forma de/).textContent).toBe('forma de be');
    expect(within(detail()).getByRole('button', { name: 'Separar uncle' })).toBeTruthy();
    expect(terms()).toEqual(['be', 'happy']);
    expect(row('be')?.getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: 'Todas 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novas 0' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(detail()).getByRole('button', { name: 'Agrupar com…' })),
    );
    // ↓ sai da linha da base para a seguinte.
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras/happy'));
  });

  it('a base que entra em outra deixa de ter linha, com as formas junto', async () => {
    afterDelivery = [
      { ...be, status: 'learning', baseTerm: 'happy' },
      { ...am, status: 'learning', baseTerm: 'happy' },
      { ...happy, texts: 23 },
      uncle,
    ];
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await groupInto(user, 'happy');
    await reread('happy', 23);
    expect(terms()).toEqual(['happy', 'uncle']);
    expect(row('happy')?.textContent).toContain('+2 formas');
    expect(row('happy')?.getAttribute('aria-current')).toBe('true');
    expect(within(detail()).getByText(/forma de/).textContent).toBe('forma de happy');
    expect(within(detail()).getByRole('button', { name: 'Separar be' })).toBeTruthy();
    expect(within(detail()).queryByRole('button', { name: 'Separar am' })).toBeNull();
  });

  it('separar no detalhe da forma devolve a linha dela', async () => {
    afterDelivery = ungrouped;
    const user = userEvent.setup();
    await renderWords('/palavras/am');
    expect(row('be')?.getAttribute('aria-current')).toBe('true');
    await user.click(within(detail()).getByRole('button', { name: 'Separar am' }));
    await reread('be', 19);
    expect(terms()).toEqual(['be', 'happy', 'uncle', 'am']);
    expect(row('am')?.getAttribute('aria-current')).toBe('page');
    expect(row('be')?.getAttribute('aria-current')).toBeNull();
    expect(within(detail()).queryByText(/forma de/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Todas 4' })).toBeTruthy();
  });

  it('trocar de base leva a marca para a base nova', async () => {
    afterDelivery = moved;
    const user = userEvent.setup();
    await renderWords('/palavras/am');
    await groupInto(user, 'happy');
    await reread('happy', 4);
    expect(within(detail()).getByText(/forma de/).textContent).toBe('forma de happy');
    expect(row('happy')?.getAttribute('aria-current')).toBe('true');
    expect(row('happy')?.textContent).toContain('+1 forma');
    expect(row('be')?.textContent).not.toContain('forma');
  });

  it('no celular, voltar de uma palavra que virou forma leva o foco à linha da base', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    afterDelivery = grouped;
    const user = userEvent.setup();
    const { router } = await renderWords('/palavras/uncle');
    await groupInto(user, 'be');
    await reread('be', 22);
    await user.click(within(detail()).getByRole('link', { name: 'Palavras' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras'));
    await waitFor(() => expect(document.activeElement).toBe(row('be')));
  });
});
