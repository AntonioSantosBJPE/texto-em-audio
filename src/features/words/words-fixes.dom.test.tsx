import { createBrowserHistory } from '@tanstack/react-router';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { resetWordQueue } from '@/shared/words/word-queue';
import { dictionary, renderWords, USER_ID, word } from './words-test-utils';

// O que a verificação da Fase 3 apontou.

const server = vi.hoisted(() => ({
  getDictionary: vi.fn(),
  getTextWords: vi.fn(),
  getWordDetail: vi.fn(),
  getWordSentences: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('@/shared/words/words.server', () => server);
const cards = vi.hoisted(() => ({ addCards: vi.fn(), removeCards: vi.fn(), addAllCards: vi.fn() }));
vi.mock('@/shared/cards/cards.server', () => cards);

const words = [word('be', { texts: 4 }), word('am', { baseTerm: 'be' }), word("don't"), word('café')];
const sentence = {
  sentenceId: 's1',
  textId: 't1',
  number: 1,
  title: 'A aula',
  variantId: 'v1',
  original: 'I am here.',
  translation: '',
  translationLanguage: 'pt-BR',
  startMs: null,
  endMs: null,
  hasAudio: false,
  inCards: false,
};

const detail = () => screen.getByRole('article');
const heading = (name: string) => within(detail()).getByRole('heading', { name });
const row = (term: string) => document.getElementById(`word-row-${term}`);

// Só a consulta de uma coluna de Palavras casa: uma janela de 800 px, que não é a do celular.
const oneColumn = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('1000px'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  server.getDictionary.mockResolvedValue(dictionary(words));
  server.getWordDetail.mockResolvedValue({ status: 'not-found' });
  server.getWordSentences.mockResolvedValue({ total: 1, items: [sentence] });
  server.applyWordOp.mockResolvedValue({ status: 'applied' });
  cards.addCards.mockResolvedValue({ status: 'ok' });
});
afterEach(() => {
  cleanup();
  startWordDelivery(USER_ID)();
  resetWordQueue();
  localStorage.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('uma coluna numa janela que não é a do celular', () => {
  it('a palavra é a tela, com o título da página em foco, e voltar leva o foco à linha', async () => {
    oneColumn();
    const user = userEvent.setup();
    await renderWords();
    await user.click(row('be') as HTMLElement);
    const title = await screen.findByRole('heading', { level: 1, name: 'be' });
    expect(document.activeElement).toBe(title);
    await user.click(within(detail()).getByRole('link', { name: 'Palavras' }));
    await waitFor(() => expect(document.activeElement).toBe(row('be')));
  });
});

describe('idioma', () => {
  it('o escolhido sem palavras não esconde os outros: diz isso e oferece o seletor', async () => {
    server.getDictionary.mockResolvedValue(dictionary([], [], ['es']));
    await renderWords();
    expect(screen.getByText('Nenhuma palavra em inglês')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Idioma: Inglês' })).toBeTruthy();
    expect(screen.queryByText('Nenhuma palavra ainda')).toBeNull();
  });

  it.each(['zz', 'EN'])('?idioma=%s é ignorado antes de pedir o dicionário', async (value) => {
    await renderWords(`/palavras?idioma=${value}`);
    // Nenhum pedido leva o valor inválido, nem o do loader.
    expect(server.getDictionary.mock.calls.map((call) => call[0])).toEqual([{ data: {} }]);
  });
});

describe('recusa definitiva', () => {
  it('não aparece "salvo" junto do aviso', async () => {
    server.applyWordOp.mockResolvedValue({ status: 'invalid' });
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await user.keyboard('3');
    await screen.findByText(/Não foi possível salvar/);
    expect(screen.queryByText('salvo')).toBeNull();
  });

  it('a palavra que não existe mais avisa que a escolha não foi salva', async () => {
    server.applyWordOp.mockImplementation(() => {
      server.getDictionary.mockResolvedValue(dictionary(words.slice(2)));
      return Promise.resolve({ status: 'not-found' });
    });
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await user.keyboard('3');
    expect((await screen.findByText(/não está no dicionário/)).textContent).toBe(
      'A palavra “be” não está no dicionário. A sua escolha não foi salva.',
    );
  });
});

describe('foco em duas colunas', () => {
  it('seguir "forma de x" leva ao título da base', async () => {
    const user = userEvent.setup();
    await renderWords('/palavras/am');
    await user.click(within(detail()).getByRole('link', { name: 'be' }));
    await waitFor(() => expect(document.activeElement).toBe(heading('be')));
  });

  it('chegar de fora leva ao título; abrir pela lista deixa o foco nela', async () => {
    const user = userEvent.setup();
    await renderWords('/palavras/am');
    expect(document.activeElement).toBe(heading('am'));
    await user.click(row('be') as HTMLElement);
    await waitFor(() => expect(heading('be')).toBeTruthy());
    expect(document.activeElement).toBe(row('be'));
  });
});

describe('termo da URL', () => {
  it.each([
    ['BE', 'be'],
    ['don%E2%80%99t', "don't"],
    ['cafe%CC%81', 'café'],
  ])('%s abre %s', async (typed, term) => {
    await renderWords(`/palavras/${typed}`);
    expect(heading(term)).toBeTruthy();
    expect(row(term)?.getAttribute('aria-current')).toBe('page');
  });
});

describe('frases e cards', () => {
  it('cada botão é descrito pela frase dele', async () => {
    await renderWords('/palavras/be');
    const button = await screen.findByRole('button', { name: 'Cards' });
    const id = button.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('I am here.');
  });

  it('frase de texto apagado noutro lugar: avisa e relê', async () => {
    cards.addCards.mockImplementation(() => {
      server.getWordSentences.mockResolvedValue({ total: 0, items: [] });
      return Promise.resolve({ status: 'not-found' });
    });
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await user.click(await screen.findByRole('button', { name: 'Cards' }));
    await screen.findByText('Essa frase não existe mais. O texto foi apagado.');
    await screen.findByText('Nenhuma frase nos textos.');
  });
});

describe('voltar não perde a busca', () => {
  it('clicar numa linha antes dos 300 ms grava a busca na entrada da lista', async () => {
    const calls: string[] = [];
    // O histórico do navegador junta as escritas do mesmo passo; o de memória, não.
    window.history.replaceState({}, '', '/palavras');
    const { pushState, replaceState } = window.history;
    window.history.pushState = function (...args) {
      calls.push(`push ${String(args[2])}`);
      pushState.apply(this, args);
    };
    window.history.replaceState = function (...args) {
      calls.push(`replace ${String(args[2])}`);
      replaceState.apply(this, args);
    };
    const history = createBrowserHistory();
    try {
      await renderWords('/palavras', history);
      calls.length = 0;
      fireEvent.change(screen.getByRole('textbox', { name: 'Buscar palavra ou significado' }), {
        target: { value: 'b' },
      });
      fireEvent.click(row('be') as HTMLElement);
      await waitFor(() => expect(calls.some((call) => call.startsWith('push /palavras/be'))).toBe(true));
      expect(calls[0]).toBe('replace /palavras?q=b');
    } finally {
      history.destroy();
      window.history.pushState = pushState;
      window.history.replaceState = replaceState;
    }
  });
});
