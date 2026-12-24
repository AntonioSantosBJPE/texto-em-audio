import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { resetWordQueue } from '@/shared/words/word-queue';
import { dictionary, renderWords, USER_ID, word } from './words-test-utils';

const server = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getTextWords: vi.fn(),
  getWordDetail: vi.fn(),
  getWordSentences: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('@/shared/words/words.server', () => server);

const words = [
  word('be', { status: 'known', meaning: 'ser, estar', texts: 20, sentences: 214 }),
  word('am', { status: 'known', baseTerm: 'be' }),
  word('happy', { status: 'learning', meaning: 'feliz', texts: 3, sentences: 5, tags: [0] }),
  word('uncle', { meaning: 'tio', texts: 2, sentences: 3 }),
  word('wales', { status: 'ignored', meaning: 'nome próprio' }),
];

const list = () => screen.getByRole('region', { name: 'Lista de palavras' });
const terms = () =>
  within(list())
    .queryAllByRole('link')
    .map((link) => link.id.replace('word-row-', ''))
    .filter((id) => id !== '');
const searchOf = (router: { state: { location: { search: unknown } } }) =>
  router.state.location.search as Record<string, unknown>;

beforeEach(() => {
  server.getDictionary.mockResolvedValue(dictionary(words, ['aula']));
  server.getWordDetail.mockResolvedValue({ status: 'not-found' });
  server.getWordSentences.mockResolvedValue({ total: 0, items: [] });
});
afterEach(() => {
  cleanup();
  // Solta o envio: o teste seguinte abre a fila dele.
  startWordDelivery(USER_ID)();
  resetWordQueue();
  localStorage.clear();
  vi.resetAllMocks();
});

describe('lista de palavras', () => {
  it('mostra as bases com o resumo do idioma, e as etiquetas contam o grupo uma vez', async () => {
    const { container } = await renderWords();
    expect(terms()).toEqual(['be', 'happy', 'uncle', 'wales']);
    expect(screen.getByText('33%')).toBeTruthy();
    expect(screen.getByText('3 palavras')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todas 4' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ignoradas 1' })).toBeTruthy();
    expect(within(list()).getByRole('link', { name: /^be/ }).textContent).toContain('+1 forma');
    expect(screen.getByText('Escolha uma palavra na lista.')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  }, 15_000);

  it('filtrar por status escreve a URL, e clicar de novo desfaz', async () => {
    const user = userEvent.setup();
    const { router } = await renderWords();
    await user.click(screen.getByRole('button', { name: /^Aprendendo/ }));
    await waitFor(() => expect(terms()).toEqual(['happy']));
    expect(searchOf(router)).toEqual({ status: 'aprendendo' });
    await user.click(screen.getByRole('button', { name: /^Aprendendo/ }));
    await waitFor(() => expect(terms()).toHaveLength(4));
    expect(searchOf(router)).toEqual({});
  });

  it('a busca não perde letra, chega à URL e acha a base pela forma', async () => {
    const user = userEvent.setup();
    const { router } = await renderWords();
    const field = screen.getByRole('textbox', { name: 'Buscar palavra ou significado' }) as HTMLInputElement;
    await user.type(field, 'am');
    expect(field.value).toBe('am');
    await waitFor(() => expect(searchOf(router)).toEqual({ q: 'am' }));
    expect(terms()).toEqual(['be']);
    expect(field.value).toBe('am');
  });

  it('abrir uma palavra antes de o termo chegar à URL o leva junto, e voltar mostra a mesma busca', async () => {
    const user = userEvent.setup();
    const { router } = await renderWords();
    await user.type(screen.getByRole('textbox', { name: /Buscar/ }), 'unc');
    await user.click(within(list()).getByRole('link', { name: /uncle/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras/uncle'));
    expect(searchOf(router)).toEqual({ q: 'unc' });
    act(() => router.history.back());
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras'));
    expect((screen.getByRole('textbox', { name: /Buscar/ }) as HTMLInputElement).value).toBe('unc');
  });

  it('a URL recarregada traz busca, status, tag e ordem', async () => {
    await renderWords('/palavras?q=fel&status=aprendendo&tag=aula&ordem=az');
    expect(terms()).toEqual(['happy']);
    expect((screen.getByRole('textbox', { name: /Buscar/ }) as HTMLInputElement).value).toBe('fel');
    expect(screen.getByRole('button', { name: /^Aprendendo/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Tag: aula' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A–Z' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('sem resultado, "Limpar busca e filtros" volta a tudo', async () => {
    const user = userEvent.setup();
    const { router } = await renderWords('/palavras?q=zebra&status=novas');
    expect(screen.getByText('Nada encontrado para “zebra”')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Limpar busca e filtros' }));
    await waitFor(() => expect(terms()).toHaveLength(4));
    expect(searchOf(router)).toEqual({});
  });

  it('mostra 100 por vez e, no "Mostrar mais", leva o foco à primeira linha que chegou', async () => {
    const many = Array.from({ length: 150 }, (_, index) => word(`w${String(index).padStart(3, '0')}`));
    server.getDictionary.mockResolvedValue(dictionary(many));
    const user = userEvent.setup();
    const { router } = await renderWords();
    expect(terms()).toHaveLength(100);
    expect(screen.getByText('100 de 150')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Mostrar mais' }));
    await waitFor(() => expect(terms()).toHaveLength(150));
    expect(searchOf(router)).toEqual({ mostrar: 200 });
    await waitFor(() => expect(document.activeElement?.id).toBe('word-row-w100'));
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).toBeNull();
  });

  it('o seletor de idioma só aparece com mais de um, e trocar larga a tag e a palavra aberta', async () => {
    server.getDictionary.mockResolvedValue(dictionary(words, ['aula'], ['en', 'es']));
    const user = userEvent.setup();
    const { router } = await renderWords('/palavras/uncle?tag=aula');
    // O menu chega à parte: até lá o gatilho não abre nada.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Idioma: Inglês' }).getAttribute('aria-haspopup')).toBe('menu'),
    );
    await user.click(screen.getByRole('button', { name: 'Idioma: Inglês' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Espanhol' }));
    await waitFor(() => expect(searchOf(router)).toEqual({ idioma: 'es' }));
    expect(router.state.location.pathname).toBe('/palavras');
    expect(server.getDictionary).toHaveBeenLastCalledWith({ data: { language: 'es' } });
  });

  it('dicionário vazio convida a salvar um texto', async () => {
    server.getDictionary.mockResolvedValue(dictionary([], [], []));
    await renderWords();
    expect(screen.getByText('Nenhuma palavra ainda')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir para Textos' }).getAttribute('href')).toBe('/textos');
  });

  it('falha ao carregar mostra o aviso, e "Tentar de novo" carrega', async () => {
    server.getDictionary.mockRejectedValueOnce(new Error('rede'));
    const user = userEvent.setup();
    await renderWords();
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar as palavras');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(terms()).toHaveLength(4));
  });

  it('↑ e ↓ percorrem a lista filtrada e "/" leva à busca; dentro do campo, as setas são do campo', async () => {
    const user = userEvent.setup();
    const { router } = await renderWords('/palavras/uncle?status=novas');
    await user.keyboard('{ArrowDown}');
    expect(router.state.location.pathname).toBe('/palavras/uncle');
    await user.click(screen.getByRole('button', { name: /^Todas/ }));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras/wales'));
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/palavras/uncle'));
    await user.keyboard('/');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Buscar/ }));
    await user.keyboard('{ArrowDown}');
    expect(router.state.location.pathname).toBe('/palavras/uncle');
  });
});
