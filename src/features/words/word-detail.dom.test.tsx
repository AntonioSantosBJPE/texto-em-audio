import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
const cards = vi.hoisted(() => ({ addCards: vi.fn(), removeCards: vi.fn(), addAllCards: vi.fn() }));
vi.mock('@/shared/cards/cards.server', () => cards);

const words = [
  word('be', { status: 'learning', meaning: 'ser', texts: 4, sentences: 9 }),
  word('am', { status: 'learning', baseTerm: 'be' }),
  word('uncle', { meaning: 'tio' }),
];

const found = (term: string, note = '') => ({
  status: 'found',
  word: { term, status: 'learning', meaning: 'ser', baseTerm: term === 'am' ? 'be' : null, note },
  forms: [],
  texts: term === 'am' ? 1 : 4,
  sentences: term === 'am' ? 2 : 9,
  history: [
    { kind: 'status', from: 'new', to: 'learning', baseTerm: null, term, source: 'triage', at: '2026-12-03T12:00:00Z' },
  ],
});

const sentence = (index: number) => ({
  sentenceId: `s${index}`,
  textId: 't1',
  number: 1,
  title: 'A aula',
  variantId: 'v1',
  original: `I am here ${index}.`,
  translation: `Estou aqui ${index}.`,
  translationLanguage: 'pt-BR',
  startMs: null,
  endMs: null,
  hasAudio: false,
  inCards: false,
});

const sent = () => server.applyWordOp.mock.calls.map((call) => call[0].data);
const pressed = () =>
  within(screen.getByRole('group', { name: 'Status' }))
    .getAllByRole('button', { pressed: true })
    .map((button) => button.textContent);

beforeEach(() => {
  server.getDictionary.mockResolvedValue(dictionary(words));
  server.getWordDetail.mockImplementation(({ data }) => Promise.resolve(found(data.term, 'da base')));
  server.getWordSentences.mockImplementation(({ data }) =>
    Promise.resolve({
      total: 7,
      items: Array.from({ length: data.page === 1 ? 5 : 2 }, (_, i) => sentence((data.page - 1) * 5 + i)),
    }),
  );
  server.applyWordOp.mockResolvedValue({ status: 'applied' });
  cards.addCards.mockResolvedValue({ status: 'ok' });
});
afterEach(() => {
  cleanup();
  // Solta o envio: o teste seguinte abre a fila dele.
  startWordDelivery(USER_ID)();
  resetWordQueue();
  localStorage.clear();
  vi.resetAllMocks();
});

describe('detalhe da palavra', () => {
  it('mostra contagens, significado, anotação, frases, formas, dicionários e histórico', async () => {
    const { container } = await renderWords('/palavras/be');
    const detail = screen.getByRole('article');
    expect(detail.textContent).toContain('inglês · 4 textos · 9 frases');
    expect((screen.getByRole('textbox', { name: 'Significado' }) as HTMLInputElement).value).toBe('ser');
    await waitFor(() =>
      expect((screen.getByRole('textbox', { name: 'Anotação' }) as HTMLTextAreaElement).value).toBe('da base'),
    );
    expect(screen.getByText('Frases onde aparece · 7')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Separar am' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Cambridge/ }).getAttribute('href')).toBe(
      'https://dictionary.cambridge.org/dictionary/english/be',
    );
    expect(screen.getByText('nova → aprendendo')).toBeTruthy();
    expect(pressed()).toEqual(['Aprendendo']);
    expect(await axeViolations(container)).toEqual([]);
  }, 15_000);

  // O servidor daqui não muda o que devolve: quem olha a tela depois da escolha segura o envio.
  const holdSend = () => server.applyWordOp.mockReturnValue(new Promise(() => undefined));

  it('1 a 4 mudam o status e gravam; no campo, o número é texto', async () => {
    const user = userEvent.setup();
    let deliver: (result: { status: string }) => void = () => undefined;
    server.applyWordOp.mockReturnValueOnce(new Promise((resolve) => (deliver = resolve)));
    await renderWords('/palavras/uncle');
    await user.keyboard('3');
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ kind: 'status', terms: ['uncle'], status: 'known', source: 'words' });
    expect(pressed()).toEqual(['Conhecida']);
    expect(screen.queryByText('salvo')).toBeNull();
    server.getDictionary.mockResolvedValue(
      dictionary(words.map((item) => (item.term === 'uncle' ? { ...item, status: 'known' as const } : item))),
    );
    deliver({ status: 'applied' });
    await waitFor(() => expect(screen.getByText('salvo')).toBeTruthy());
    await user.type(screen.getByRole('textbox', { name: 'Significado' }), ' 1');
    expect(pressed()).toEqual(['Conhecida']);
    await waitFor(() => expect(sent().at(-1)).toMatchObject({ kind: 'meaning', term: 'uncle', value: 'tio 1' }));
  });

  it('a forma aponta a base e edita o significado e a anotação dela', async () => {
    const user = userEvent.setup();
    await renderWords('/palavras/am');
    expect(screen.getByText(/forma de/).textContent).toBe('forma de be');
    const note = await screen.findByRole('textbox', { name: 'Anotação' });
    await user.type(note, '!');
    await user.tab();
    await waitFor(() => expect(sent()[0]).toMatchObject({ kind: 'note', term: 'be', value: 'da base!' }));
  });

  it('separar tira a forma na hora', async () => {
    holdSend();
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await user.click(screen.getByRole('button', { name: 'Separar am' }));
    expect(screen.queryByRole('button', { name: 'Separar am' })).toBeNull();
    await waitFor(() => expect(sent()[0]).toMatchObject({ kind: 'ungroup', term: 'am' }));
  });

  it('mostra as frases de 5 em 5 com o destaque, e "+ Cards" marca só a frase', async () => {
    const user = userEvent.setup();
    const { container } = await renderWords('/palavras/be');
    await screen.findByText('Frases onde aparece · 7');
    expect(screen.getAllByRole('button', { name: 'Ouvir' })).toHaveLength(5);
    expect(container.querySelector('mark')?.textContent).toBe('am');
    expect(screen.getAllByRole('link', { name: '#001 A aula' })[0]?.getAttribute('href')).toBe('/textos/t1');
    await user.click(screen.getByRole('button', { name: 'Mostrar mais frases' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Ouvir' })).toHaveLength(7));
    expect(screen.queryByRole('button', { name: 'Mostrar mais frases' })).toBeNull();
    const add = screen.getAllByRole('button', { name: 'Cards' });
    await user.click(add[6] as HTMLElement);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Nos cards' })).toHaveLength(1));
    expect(cards.addCards).toHaveBeenCalledWith({ data: { sentenceId: 's6' } });
  });

  it('tirar um card já respondido pede confirmação antes', async () => {
    server.getWordSentences.mockResolvedValue({ total: 1, items: [{ ...sentence(0), inCards: true }] });
    cards.removeCards.mockResolvedValueOnce({ status: 'confirm' }).mockResolvedValue({ status: 'ok' });
    const user = userEvent.setup();
    await renderWords('/palavras/be');
    await user.click(await screen.findByRole('button', { name: 'Nos cards' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    await user.click(within(dialog).getByRole('button', { name: /Tirar/ }));
    await screen.findByRole('button', { name: 'Cards' });
    expect(cards.removeCards).toHaveBeenLastCalledWith({ data: { sentenceId: 's0', confirmed: true } });
  });

  it('com a rede fora, a escolha fica na tela e as frases oferecem nova tentativa', async () => {
    server.applyWordOp.mockRejectedValue(new Error('rede'));
    server.getWordSentences.mockRejectedValueOnce(new Error('rede'));
    server.getWordDetail.mockRejectedValue(new Error('rede'));
    const user = userEvent.setup();
    await renderWords('/palavras/uncle');
    await user.keyboard('2');
    expect(pressed()).toEqual(['Aprendendo']);
    expect(screen.queryByText('salvo')).toBeNull();
    expect(screen.getByText('Não foi possível carregar a anotação.')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Anotação' })).toBeNull();
    const retry = screen.getByText('Não foi possível carregar as frases.').parentElement as HTMLElement;
    await user.click(within(retry).getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Frases onde aparece · 7');
  });

  it('palavra que não existe diz isso', async () => {
    await renderWords('/palavras/zzz');
    expect(screen.getByRole('alert').textContent).toBe('A palavra “zzz” não está no dicionário.');
    expect(server.getWordDetail).not.toHaveBeenCalled();
  });

  it('"Voltar à lista" mantém o idioma, a busca e os filtros', async () => {
    await renderWords('/palavras/zzz?idioma=es&q=ga&status=novas');
    const href = screen.getByRole('link', { name: 'Voltar à lista' }).getAttribute('href') ?? '';
    const back = new URL(href, 'http://app.test');
    expect(back.pathname).toBe('/palavras');
    expect(Object.fromEntries(back.searchParams)).toEqual({ idioma: 'es', q: 'ga', status: 'novas' });
  });
});
