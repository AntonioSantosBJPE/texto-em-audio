import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextSummary } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';

const server = vi.hoisted(() => ({
  saveText: vi.fn(),
  getText: vi.fn(),
  getNewTextData: vi.fn(),
  getTexts: vi.fn(),
  searchTexts: vi.fn(),
  archiveText: vi.fn(),
  unarchiveText: vi.fn(),
  deleteText: vi.fn(),
}));
vi.mock('./texts.server', () => server);
const { sentencesLabel } = await import('@/shared/lib/labels');
const { renderScreens, summary } = await import('./list-test-utils');
const { textKeys } = await import('./queries');
const { TextList, countLabel, listCountLabel } = await import('./text-list');
const { TextEditorLoadError, TextListError, TextListSkeleton } = await import('./text-states');

afterEach(cleanup);
beforeEach(() => {
  vi.resetAllMocks();
});

const renderWith = (Page: () => React.ReactNode, texts?: TextSummary[]) => renderScreens(texts, { Page });

describe('lista de textos', () => {
  it('mostra os cartões na ordem recebida, com número de 3 dígitos, fase, tags e frases', async () => {
    const first = summary({
      number: 12,
      title: 'The Lost Key',
      phase: 'mastering',
      tags: ['iniciante'],
      sentenceCount: 1,
    });
    const second = summary({
      number: 3,
      title: 'A Rainy Saturday',
      phase: 'done',
      sentenceCount: 0,
      incompleteReason: 'sentences',
    });
    await renderWith(TextList, [first, second]);
    const links = screen
      .getAllByRole('link')
      .filter((link) => /^\/textos\/(?!novo|arquivados)[^/]+$/.test(link.getAttribute('href') ?? ''));
    expect(links.map((link) => link.textContent)).toEqual(['The Lost Key', 'A Rainy Saturday']);
    const [card1, card2] = screen.getAllByRole('listitem');
    expect(card1?.textContent).toContain('012');
    expect(card1?.textContent).toContain('Dominando');
    expect(card1?.textContent).toContain('iniciante');
    expect(card1?.textContent).toContain('1 frase');
    expect(card1?.textContent).not.toContain('1 frases');
    expect(card2?.textContent).toContain('003');
    expect(card2?.textContent).toContain('Concluído');
    expect(card2?.textContent).toContain('Incompleto · faltam frases');
    expect(card2?.textContent).not.toContain('sem frases');
    expect(card1?.textContent).not.toContain('Incompleto');
  });

  it('o cartão diz o motivo do incompleto: faltam frases ou falta áudio, e só quando falta', async () => {
    const noSentences = summary({ title: 'Sem frases', sentenceCount: 0, incompleteReason: 'sentences' });
    const noAudio = summary({ title: 'Sem áudio', sentenceCount: 4, incompleteReason: 'audio' });
    const complete = summary({ title: 'Completo', sentenceCount: 4 });
    await renderWith(TextList, [noSentences, noAudio, complete]);
    const [first, second, third] = screen.getAllByRole('listitem');
    expect(first?.textContent).toContain('Incompleto · faltam frases');
    expect(first?.textContent).not.toContain('falta áudio');
    expect(second?.textContent).toContain('Incompleto · falta áudio');
    expect(second?.textContent).not.toContain('faltam frases');
    expect(second?.textContent).toContain('4 frases');
    expect(third?.textContent).not.toContain('Incompleto');
  });

  it('o cartão diz "falta marcação" e mantém a contagem de frases', async () => {
    const unmarked = summary({ title: 'Sem marcação', sentenceCount: 4, incompleteReason: 'marking' });
    await renderWith(TextList, [unmarked]);
    const [card] = screen.getAllByRole('listitem');
    expect(card?.textContent).toContain('Incompleto · falta marcação');
    expect(card?.textContent).not.toContain('falta áudio');
    expect(card?.textContent).toContain('4 frases');
  });

  it('cada cartão tem um link com o título como nome, para o Detalhe do texto', async () => {
    const text = summary({ title: 'Kate from Leeds' });
    await renderWith(TextList, [text]);
    const link = screen.getByRole('link', { name: 'Kate from Leeds' });
    expect(link.getAttribute('href')).toBe(`/textos/${text.id}`);
    expect(within(screen.getByRole('listitem')).getAllByRole('link')).toHaveLength(1);
  });

  it('a linha de contagem usa singular e soma os concluídos', async () => {
    expect(countLabel(1, 0)).toBe('1 texto');
    expect(countLabel(20, 1)).toBe('20 textos · 1 concluído');
    expect(countLabel(20, 7)).toBe('20 textos · 7 concluídos');
    expect(sentencesLabel(14)).toBe('14 frases');
    await renderWith(TextList, [summary({ phase: 'done' }), summary({ title: 'Outro' })]);
    expect(screen.getByText('2 textos · 1 concluído')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Textos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Novo texto' }).getAttribute('href')).toBe('/textos/novo');
  });

  it('primeiro uso: convite com um só "Novo texto" e sem lista', async () => {
    await renderWith(TextList, []);
    expect(screen.getByText('Cadastre seu primeiro texto')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Novo texto' })).toHaveLength(1);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('erro: mensagem e "Tentar de novo" chama a nova tentativa', async () => {
    const retry = vi.fn();
    await renderWith(() => <TextListError onRetry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar os textos');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('carregando: esqueleto com título e estado acessível', async () => {
    await renderWith(TextListSkeleton);
    expect(screen.getByRole('heading', { level: 1, name: 'Textos' })).toBeTruthy();
    // Dois cartões, como no protótipo.
    expect(screen.getByRole('status', { name: 'Carregando os textos' }).children).toHaveLength(2);
  });

  it('falha ao abrir o cadastro: mensagem em português e "Tentar de novo" chama a nova tentativa', async () => {
    const retry = vi.fn();
    await renderWith(() => <TextEditorLoadError onRetry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar o texto');
    expect(screen.getByRole('alert').textContent).toContain('Confira a conexão e tente de novo.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('sem violações de acessibilidade (axe) com textos, vazio e erro', async () => {
    const withTexts = await renderWith(TextList, [summary({ tags: ['a'] }), summary({ title: 'B', number: 2 })]);
    expect(await axeViolations(withTexts.container)).toEqual([]);
    cleanup();
    const empty = await renderWith(TextList, []);
    expect(await axeViolations(empty.container)).toEqual([]);
    cleanup();
    const error = await renderWith(() => <TextListError onRetry={() => {}} />);
    expect(await axeViolations(error.container)).toEqual([]);
  });
});

const user = () => userEvent.setup();

describe('C-13: estados da lista', () => {
  const full = () => [
    summary({ number: 3, title: 'Casa nova', phase: 'practicing', tags: ['casa'] }),
    summary({ number: 2, title: 'Na estação', phase: 'new', tags: ['viagem'] }),
    summary({ number: 1, title: 'Arquivado antigo', archived: true }),
  ];

  it('nenhum resultado: resumo de busca, fase e tags, e "Limpar" tira tudo', async () => {
    server.searchTexts.mockResolvedValue([]);
    const { router } = await renderScreens(full(), { url: '/textos?fase=dominando&tags=viagem&busca=farol' });
    await screen.findByText('Nenhum texto encontrado');
    expect(screen.getByText('“farol” · Dominando · #viagem')).toBeTruthy();
    expect(screen.getByText('0 de 2 textos')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver arquivados (1)' })).toBeTruthy();
    await user().click(screen.getByRole('button', { name: 'Limpar busca e filtros' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(screen.getByRole('link', { name: 'Casa nova' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Buscar textos' }) as HTMLInputElement).value).toBe('');
  });

  it('tag da URL que não existe mais fica como etiqueta removível, com "Nenhum texto encontrado"', async () => {
    const { router } = await renderScreens(full(), { url: '/textos?tags=sumiu' });
    await screen.findByText('Nenhum texto encontrado');
    expect(screen.getByText('#sumiu', { selector: 'p' })).toBeTruthy();
    await user().click(screen.getByRole('button', { name: 'Remover a tag sumiu' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(screen.getByRole('link', { name: 'Casa nova' })).toBeTruthy();
  });

  it('todos arquivados: convite a cadastrar e link dos arquivados, sem busca nem filtros', async () => {
    await renderScreens([summary({ archived: true }), summary({ archived: true })]);
    expect(screen.getByText('Todos os textos estão arquivados')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Novo texto' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver arquivados (2)' }).getAttribute('href')).toBe('/textos/arquivados');
    expect(screen.queryByRole('textbox', { name: 'Buscar textos' })).toBeNull();
  });

  it('sem arquivados, o link dos arquivados não aparece', async () => {
    await renderScreens([summary()]);
    expect(screen.queryByRole('link', { name: /Ver arquivados/ })).toBeNull();
  });

  it('tela de arquivados: lista só os arquivados, do mais novo ao mais antigo, e o vazio', async () => {
    const older = summary({ number: 1, title: 'Mais antigo', archived: true, createdAt: '2026-01-01T00:00:00.000Z' });
    const newer = summary({ number: 2, title: 'Mais novo', archived: true, createdAt: '2026-02-01T00:00:00.000Z' });
    await renderScreens([older, newer, summary({ title: 'Ativo' })], { url: '/textos/arquivados' });
    expect(screen.getByRole('heading', { level: 1, name: 'Arquivados' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Mais novo',
      'Mais antigo',
    ]);
    expect(screen.getByRole('link', { name: 'Textos' }).getAttribute('href')).toBe('/textos');
    cleanup();
    await renderScreens([summary()], { url: '/textos/arquivados' });
    expect(screen.getByText('Nenhum texto arquivado')).toBeTruthy();
  });
});

describe('filtros e ordem', () => {
  const texts = () => [
    summary({
      number: 3,
      title: 'Casa nova',
      phase: 'practicing',
      tags: ['casa'],
      createdAt: '2026-03-01T00:00:00.000Z',
    }),
    summary({
      number: 2,
      title: 'Árvore',
      phase: 'new',
      tags: ['casa', 'viagem'],
      createdAt: '2026-02-01T00:00:00.000Z',
    }),
    summary({ number: 1, title: 'Zebra', phase: 'new', createdAt: '2026-01-01T00:00:00.000Z' }),
  ];
  const titles = () => screen.getAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent);

  it('fase filtra, os números das fases e o total do cabeçalho não mudam, e o contador diz "1 de 3"', async () => {
    const { router } = await renderScreens(texts(), { url: '/textos?fase=praticando' });
    expect(titles()).toEqual(['Casa nova']);
    expect(screen.getByText('1 de 3 textos')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Novo\s+2/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Todos\s+3/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Praticando/ }).getAttribute('aria-pressed')).toBe('true');
    await user().click(screen.getByRole('button', { name: /Todos/ }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(titles()).toHaveLength(3);
    expect(screen.getByText('3 textos', { selector: 'span' })).toBeTruthy();
  });

  it('tags somam (E) pelo menu, que continua aberto ao marcar várias; só mostra tags dos não arquivados', async () => {
    const withArchived = [...texts(), summary({ archived: true, tags: ['so-arquivado'] })];
    const { router } = await renderScreens(withArchived);
    const u = user();
    await u.click(screen.getByRole('button', { name: 'Filtrar por tag' }));
    expect(screen.queryByRole('menuitemcheckbox', { name: '#so-arquivado' })).toBeNull();
    await u.click(screen.getByRole('menuitemcheckbox', { name: '#casa' }));
    await u.click(screen.getByRole('menuitemcheckbox', { name: '#viagem' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).toEqual({ tags: 'casa,viagem' }));
    expect(titles()).toEqual(['Árvore']);
    expect(screen.getByRole('button', { name: 'Remover a tag casa' })).toBeTruthy();
  });

  it('sem nenhuma tag nos textos, o "+ tag" não aparece', async () => {
    await renderScreens([summary()]);
    expect(screen.queryByRole('button', { name: 'Filtrar por tag' })).toBeNull();
  });

  it('as três ordens, pelo menu e pela URL', async () => {
    const { router } = await renderScreens(texts());
    expect(titles()).toEqual(['Casa nova', 'Árvore', 'Zebra']);
    const u = user();
    await u.click(screen.getByRole('button', { name: /Ordenar/ }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Título' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ ordem: 'titulo' }));
    expect(titles()).toEqual(['Árvore', 'Casa nova', 'Zebra']);
    await u.click(screen.getByRole('button', { name: /Ordenar/ }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Número' }));
    await waitFor(() => expect(titles()).toEqual(['Zebra', 'Árvore', 'Casa nova']));
  });

  it('contador no singular', () => {
    expect(listCountLabel(1, 1, false)).toBe('1 texto');
    expect(listCountLabel(0, 1, true)).toBe('0 de 1 texto');
    expect(listCountLabel(1, 20, true)).toBe('1 de 20 textos');
    expect(listCountLabel(20, 20, false)).toBe('20 textos');
  });
});

describe('C-13 e C-14: escutas na lista', () => {
  const titles = () => screen.getAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent);
  const texts = () => [
    summary({ number: 3, title: 'Nunca ouvido', createdAt: '2026-03-01T00:00:00.000Z' }),
    summary({
      number: 2,
      title: 'Estudado antes',
      createdAt: '2026-01-01T00:00:00.000Z',
      listens: 23,
      lastListenAt: '2026-04-01T10:00:00.000Z',
    }),
    summary({
      number: 1,
      title: 'Estudado agora',
      createdAt: '2026-02-01T00:00:00.000Z',
      listens: 1,
      lastListenAt: '2026-04-02T10:00:00.000Z',
    }),
  ];
  const card = (title: string) => screen.getByRole('heading', { name: title }).closest('li') as HTMLElement;

  beforeEach(() => {
    window.localStorage.clear();
    resetListenQueue();
  });
  afterEach(() => resetListenQueue());

  it('o cartão diz "N escutas" (singular com uma) e não diz nada com zero', async () => {
    await renderWith(TextList, texts());
    expect(within(card('Estudado antes')).getByText('23 escutas')).toBeTruthy();
    expect(within(card('Estudado agora')).getByText('1 escuta')).toBeTruthy();
    expect(card('Nunca ouvido').textContent).not.toMatch(/escuta/);
    expect(card('Nunca ouvido').textContent).not.toContain(' 0');
  });

  it('texto sem frases e sem escuta não renderiza a linha de contagens (nada de span vazio)', async () => {
    await renderWith(TextList, [summary({ title: 'Vazio', incompleteReason: 'sentences', sentenceCount: 0 })]);
    const empty = card('Vazio');
    expect(empty.textContent).not.toMatch(/escuta|sem frases|\d+ frases?/);
    expect(empty.querySelector('[class*="ml-auto"]')).toBeNull();
  });

  it('"Estudados recentemente" pelo menu vai para a URL, ordena pela última escuta e deixa os sem escuta no fim', async () => {
    const { router } = await renderWith(TextList, texts());
    expect(titles()).toEqual(['Nunca ouvido', 'Estudado agora', 'Estudado antes']);
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: /Ordenar/ }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Estudados recentemente' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ ordem: 'estudados' }));
    expect(titles()).toEqual(['Estudado agora', 'Estudado antes', 'Nunca ouvido']);
    expect(screen.getByRole('button', { name: 'Ordenar: Estudados recentemente' })).toBeTruthy();
  });

  it('a URL com ordem=estudados abre já ordenada', async () => {
    await renderScreens(texts(), { url: '/textos?ordem=estudados' });
    expect(titles()).toEqual(['Estudado agora', 'Estudado antes', 'Nunca ouvido']);
  });

  it('escuta na fila sobe o contador do cartão na hora, e a confirmação do servidor busca a lista de novo', async () => {
    const send = deferred<{ status: 'recorded' }>();
    configureListenQueue(() => send.promise);
    getListenQueue()?.signIn('usuario-1');
    const list = texts();
    const target = list[1] as TextSummary;
    server.getTexts.mockResolvedValue([list[0], { ...target, listens: 24 }, list[2]]);
    const { queryClient } = await renderWith(TextList, list);
    expect(within(card('Estudado antes')).getByText('23 escutas')).toBeTruthy();

    act(() => {
      getListenQueue()?.enqueue({ textId: target.id, variantId: newId() });
    });
    expect(within(card('Estudado antes')).getByText('24 escutas')).toBeTruthy();
    expect(server.getTexts).not.toHaveBeenCalled();

    await act(async () => {
      send.resolve({ status: 'recorded' });
    });
    await waitFor(() => expect(server.getTexts).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryClient.getQueryData<TextSummary[]>(textKeys.list())?.[1]?.listens).toBe(24));
    expect(within(card('Estudado antes')).getByText('24 escutas')).toBeTruthy();
  });
});

describe('campo de busca e URL', () => {
  const texts = () => [summary({ number: 2, title: 'Rain' }), summary({ number: 1, title: 'Sun' })];

  it('Enter aplica na hora e "x" limpa na hora, devolvendo o foco ao campo', async () => {
    server.searchTexts.mockResolvedValue([]);
    const { router } = await renderScreens(texts());
    const u = user();
    const field = screen.getByRole('textbox', { name: 'Buscar textos' });
    await u.type(field, 'rain{Enter}');
    expect(router.state.location.search).toEqual({ busca: 'rain' });
    await u.click(screen.getByRole('button', { name: 'Limpar busca' }));
    expect(router.state.location.search).toEqual({});
    expect((field as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(field);
  });

  it('busca só com espaços ou acento solto vale como sem busca: lista inteira, nada consultado, URL sem busca', async () => {
    server.searchTexts.mockResolvedValue([]);
    const { router } = await renderScreens(texts(), { url: '/textos?busca=%20%20' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    const u = user();
    const field = screen.getByRole('textbox', { name: 'Buscar textos' });
    await u.type(field, '\u0301{Enter}');
    expect(router.state.location.search).toEqual({});
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(server.searchTexts).not.toHaveBeenCalled();
  });

  it('a URL muda por fora: o campo acompanha e o timer pendente não escreve por cima', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      server.searchTexts.mockResolvedValue([]);
      const { router } = await renderScreens(texts(), { url: '/textos?busca=sun' });
      const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const field = screen.getByRole('textbox', { name: 'Buscar textos' }) as HTMLInputElement;
      expect(field.value).toBe('sun');
      await u.type(field, 'ny');
      // Menu "Textos": lista limpa antes dos 300 ms.
      await router.navigate({ to: '/textos' });
      await waitFor(() => expect(field.value).toBe(''));
      await vi.advanceTimersByTimeAsync(1000);
      expect(router.state.location.search).toEqual({});
      expect(field.value).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('saiu da lista com a tela seguinte ainda carregando: o timer não leva a navegação de volta à lista', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      server.searchTexts.mockResolvedValue([]);
      const slow = deferred<null>();
      const { router } = await renderScreens(texts(), { newLoader: () => slow.promise });
      const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await u.type(screen.getByRole('textbox', { name: 'Buscar textos' }), 'ra');
      // A lista segue montada enquanto o loader de "novo" não responde; os 300 ms vencem nesse intervalo.
      void router.navigate({ to: '/textos/novo' });
      await vi.advanceTimersByTimeAsync(1000);
      slow.resolve(null);
      await waitFor(() => expect(screen.getByText('Cadastro novo')).toBeTruthy());
      expect(router.state.location.pathname).toBe('/textos/novo');
      expect(router.state.location.search).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  it('digitar espera 300 ms e abrir um cartão antes disso não perde o termo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      server.searchTexts.mockResolvedValue([]);
      const { router } = await renderScreens(texts());
      const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await u.type(screen.getByRole('textbox', { name: 'Buscar textos' }), 'ra');
      expect(router.state.location.search).toEqual({});
      await u.click(screen.getByRole('link', { name: 'Sun' }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/textos\/[^/]+$/));
      router.history.back();
      await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
      expect(router.state.location.search).toEqual({ busca: 'ra' });
    } finally {
      vi.useRealTimers();
    }
  });
});
