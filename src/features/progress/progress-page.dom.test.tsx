import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayStats, ProgressData } from '@/domain/progress/contract';
import { addDays } from '@/domain/progress/days';
import { axeViolations } from '@/shared/lib/test/axe';

const getProgress = vi.hoisted(() => vi.fn());
vi.mock('./progress.server', () => ({ getProgress }));

const delivered = vi.hoisted(() => ({ study: () => {}, listen: () => {}, review: () => {}, word: () => {} }));
vi.mock('@/shared/words/word-queue', () => ({
  getWordQueue: () => ({
    onSettled: (run: () => void) => {
      delivered.word = run;
      return () => {};
    },
  }),
}));
vi.mock('@/shared/listen/use-listen-queue', () => ({
  useOnStudySessionDelivered: (run: () => void) => {
    delivered.study = run;
  },
  useOnListenDelivered: (run: () => void) => {
    delivered.listen = run;
  },
}));
vi.mock('@/shared/review/review-queue', () => ({
  useOnReviewDelivered: (run: () => void) => {
    delivered.review = run;
  },
}));

const TODAY = '2027-03-24';

const day = (offset: number, seconds: number, listens = 0, audioMs = 0): DayStats => ({
  day: addDays(TODAY, -offset),
  seconds,
  listens,
  audioMs,
  answers: 0,
  firsts: 0,
  correct: 0,
});

function progressData(overrides: Partial<ProgressData> = {}): ProgressData {
  return {
    status: 'ok',
    today: TODAY,
    tag: null,
    tags: ['um', 'dois', 'tres', 'quatro', 'cinco'].map((name, index) => ({ name, texts: 9 - index })),
    hasActivity: true,
    goal: { current: 20, changes: [] },
    // Hoje 25 min (bate), ontem 10 min, e um dia de 40 dias atrás (fora dos 30d).
    days: [day(40, 3600, 7, 3_600_000), day(1, 600, 2, 60_000), day(0, 1500, 3, 120_000)],
    top: { '7d': [], '30d': [], '90d': [], tudo: [] },
    words: {
      now: 50,
      percent: 68,
      series: [
        { day: addDays(TODAY, -90), known: 40 },
        { day: TODAY, known: 50 },
      ],
    },
    texts: { new: 2, unraveling: 1, practicing: 0, mastering: 0, done: 1 },
    cards: { total: 0, mature: 0 },
    ...overrides,
  };
}

const byTag = (input: { data: { tag?: string } }) => Promise.resolve(progressData({ tag: input.data.tag ?? null }));

async function renderProgress(entry = '/progresso') {
  const { Route } = await import('@/routes/_authed/progresso');
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ ...(Route.options as object), getParentRoute: () => root, path: '/progresso' } as never),
      ...['/', '/textos', '/textos/$textId'].map((path) =>
        createRoute({ getParentRoute: () => root, path, component: () => <p>{path}</p> }),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: [entry] }),
    context: { queryClient },
  } as never);
  await router.load();
  return {
    router,
    queryClient,
    user: userEvent.setup(),
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

const tile = (label: string) =>
  within(screen.getByRole('list', { name: 'Números' }))
    .getByText(label)
    .closest('li') as HTMLElement;
const dayStats = () =>
  within(screen.getByRole('list', { name: 'Resumo dos dias' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);
const panel = (name: string) => screen.getByRole('region', { name });
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

beforeEach(() => {
  getProgress.mockReset();
  getProgress.mockImplementation(byTag);
});

afterEach(cleanup);

describe('Progresso', () => {
  it('passa no axe com dados, com tag e na conta nova', async () => {
    for (const entry of ['/progresso', '/progresso?tag=um']) {
      // biome-ignore lint/performance/noAwaitInLoops: uma tela de cada vez
      const { container } = await renderProgress(entry);
      await screen.findByRole('region', { name: 'Textos mais ouvidos' });
      expect(await axeViolations(container), entry).toEqual([]);
      cleanup();
    }
    getProgress.mockResolvedValue(progressData({ hasActivity: false, days: [] }));
    const { container } = await renderProgress();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('falha sem dado nenhum na tela mostra o painel, não o esqueleto, e tentar de novo carrega', async () => {
    getProgress.mockRejectedValue(new Error('rede'));
    const { ProgressPage } = await import('./progress-page');
    const root = createRootRoute();
    // Sem o loader da rota: a falha chega com a tela já montada.
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/progresso', component: ProgressPage }),
        createRoute({ getParentRoute: () => root, path: '/', component: () => null }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/progresso'] }),
    });
    await router.load();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>,
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível carregar o progresso');
    expect(screen.queryByRole('status', { name: 'Carregando o progresso' })).toBeNull();
    getProgress.mockImplementation(byTag);
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Números' })).toBeTruthy());
  });

  it('com um texto só, escreve no singular', async () => {
    getProgress.mockResolvedValue(
      progressData({ tag: 'um', texts: { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 1 } }),
    );
    await renderProgress('/progresso?tag=um');
    expect(tile('Textos concluídos').textContent).toBe('Textos concluídos1de 1 texto');
    expect(screen.getByRole('region', { name: 'Tag um' }).textContent).toContain('1/1 texto concluído ·');
  });

  it('abre em 30d e dia, com os números do período', async () => {
    await renderProgress();
    expect(pressed('30d')).toBe('true');
    expect(pressed('dia')).toBe('true');
    expect(screen.getByText('23 fev a 24 mar 2027')).toBeTruthy();
    // 25 + 10 min, só do período; média desde o primeiro dia com estudo, que é anterior a ele.
    expect(tile('Tempo de estudo').textContent).toBe('Tempo de estudo35minmédia 1 min/dia');
    expect(tile('Escutas').textContent).toContain('5');
    expect(tile('Horas de áudio').textContent).toContain('3min');
    expect(tile('Palavras conhecidas').textContent).toContain('+10 no período');
    expect(tile('Textos concluídos').textContent).toContain('de 4 textos');
    expect(dayStats()).toEqual(['3dias com estudo', '2dias com meta', '1ofensiva atual', '1maior ofensiva']);
    expect(screen.queryByRole('region', { name: /^Tag/ })).toBeNull();
  });

  it('com estudo e média abaixo de 1 min diz "menos de 1 min/dia", e sem estudo diz 0', async () => {
    // 2h35 espalhadas por 401 dias.
    getProgress.mockResolvedValue(progressData({ days: [day(400, 9300)] }));
    const { user } = await renderProgress('/progresso?periodo=tudo');
    expect(tile('Tempo de estudo').textContent).toBe('Tempo de estudo2h35menos de 1 min/dia');
    await user.click(screen.getByRole('button', { name: '7d' }));
    expect(tile('Tempo de estudo').textContent).toContain('média 0 min/dia');
  });

  it('escreve período e agrupamento na URL sem buscar de novo, e Tudo não tem a escolha', async () => {
    const { user, router } = await renderProgress();
    const calls = getProgress.mock.calls.length;
    const history = router.history.length;
    await user.click(screen.getByRole('button', { name: 'semana' }));
    expect(router.state.location.search).toEqual({ por: 'semana' });
    // Semana: nem meta nem legenda dela.
    expect(within(panel('Tempo de estudo')).queryByText('meta do dia')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Tudo' }));
    expect(router.state.location.search).toEqual({ periodo: 'tudo' });
    expect(screen.queryByRole('button', { name: 'semana' })).toBeNull();
    expect(within(panel('Tempo de estudo')).getByText('por semana')).toBeTruthy();
    expect(tile('Horas de áudio').textContent).toContain('1,0h');
    expect(tile('Palavras conhecidas').textContent).toContain('desde 24 dez 2026');
    expect(router.history.length).toBe(history);
    expect(getProgress.mock.calls.length).toBe(calls);
  });

  it('com tag some a meta e a ofensiva, aparece a faixa e a URL guarda a tag', async () => {
    const { user, router } = await renderProgress();
    await user.click(screen.getByRole('button', { name: '#um' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Tag um' })).toBeTruthy());
    expect(router.state.location.search).toEqual({ tag: 'um' });
    expect(getProgress).toHaveBeenLastCalledWith({ data: { tag: 'um' } });
    expect(screen.getByRole('region', { name: 'Tag um' }).textContent).toContain(
      '1/4 textos concluídos · 68% das palavras conhecidas',
    );
    expect(dayStats()).toEqual(['3dias com estudo']);
    expect(screen.queryByText('meta batida')).toBeNull();
    expect(within(panel('Tempo de estudo')).getByText('sem o tempo de revisão de cards')).toBeTruthy();
    expect(panel('Tempo de estudo').querySelector('[data-goal]')).toBeNull();
  });

  it('relê quando uma sessão, uma escuta, uma resposta ou uma palavra chega ao servidor', async () => {
    await renderProgress();
    for (const kind of ['study', 'listen', 'review', 'word'] as const) {
      getProgress.mockClear();
      delivered[kind]();
      // biome-ignore lint/performance/noAwaitInLoops: uma entrega de cada vez
      await waitFor(() => expect(getProgress).toHaveBeenCalledTimes(1));
    }
  });

  it('mostra quatro tags e a escolhida; o resto fica em Mais tags', async () => {
    const { user, router } = await renderProgress();
    expect(screen.queryByRole('button', { name: '#cinco' })).toBeNull();
    // O menu chega à parte; só abre depois de carregado.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Mais tags' }).getAttribute('aria-haspopup')).toBe('menu'),
    );
    await user.click(screen.getByRole('button', { name: 'Mais tags' }));
    await user.click(await screen.findByRole('menuitem', { name: '#cinco' }));
    await waitFor(() => expect(pressed('#cinco')).toBe('true'));
    expect(router.state.location.search).toEqual({ tag: 'cinco' });
  });

  it('tag que não existe sai da URL e fica o Geral', async () => {
    getProgress.mockImplementation(() => Promise.resolve(progressData()));
    const { router } = await renderProgress('/progresso?tag=apagada&periodo=7d');
    await waitFor(() => expect(router.state.location.search).toEqual({ periodo: '7d' }));
    expect(pressed('Geral')).toBe('true');
  });

  it('D20: guarda os números de antes enquanto a tag chega e quando ela falha, com o aviso', async () => {
    const { user, container } = await renderProgress();
    const before = tile('Tempo de estudo').textContent;
    let fail: (error: Error) => void = () => {};
    getProgress.mockImplementation(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    await user.click(screen.getByRole('button', { name: '#um' }));
    // A escolha marca na hora; a tela segue com o que tinha.
    expect(pressed('#um')).toBe('true');
    expect(tile('Tempo de estudo').textContent).toBe(before);
    expect(container.querySelector('[data-stale]')).toBeTruthy();
    fail(new Error('rede'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível carregar');
    expect(tile('Tempo de estudo').textContent).toBe(before);
    expect(container.querySelector('[data-stale]')).toBeNull();

    getProgress.mockImplementation(byTag);
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('region', { name: 'Tag um' })).toBeTruthy();
  });

  it('primeira leitura que falha mostra a falha, e tentar de novo carrega', async () => {
    getProgress.mockRejectedValue(new Error('rede'));
    const { user } = await renderProgress();
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar o progresso');
    expect(screen.getByRole('heading', { name: 'Progresso' })).toBeTruthy();
    getProgress.mockImplementation(byTag);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Números' })).toBeTruthy());
  });

  it('D19: conta sem atividade mostra o caminho para Textos, sem gráficos nem filtros', async () => {
    getProgress.mockResolvedValue(progressData({ hasActivity: false, days: [] }));
    await renderProgress();
    expect(screen.getByText('Seu progresso aparece aqui depois do primeiro estudo.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir para Textos' }).getAttribute('href')).toBe('/textos');
    expect(screen.queryByRole('button', { name: '30d' })).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('cada gráfico sem dado diz o que falta, sem eixo', async () => {
    getProgress.mockResolvedValue(
      progressData({
        days: [],
        texts: { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 0 },
        words: { now: 0, percent: null, series: [] },
      }),
    );
    await renderProgress();
    expect(panel('Tempo de estudo').textContent).toContain('Nenhum estudo neste período.');
    expect(panel('Tempo de estudo').querySelector('svg')).toBeNull();
    expect(panel('Textos por fase').textContent).toContain('Nenhum texto ainda.');
    expect(panel('Dias estudados').textContent).toContain('Nenhum estudo nas últimas 13 semanas.');
    expect(tile('Palavras conhecidas').textContent).toContain('nenhuma marcada');
  });

  // Os três blocos chegam à parte.
  const block = (name: string) => screen.findByRole('region', { name });
  const topText = (number: number, listens: number) => ({
    textId: `t${number}`,
    number,
    title: `Texto ${number}`,
    phase: 'practicing' as const,
    listens,
  });

  it('a curva de palavras começa no histórico, anda pelas setas e tem a tabela', async () => {
    const { user } = await renderProgress('/progresso?periodo=90d');
    getProgress.mockClear();
    const words = await block('Palavras conhecidas');
    expect(within(words).getByText('por dia')).toBeTruthy();
    within(words)
      .getByRole('group', { name: /^Palavras conhecidas/ })
      .focus();
    await user.keyboard('{End}');
    expect(within(words).getByRole('status').textContent).toBe('quarta, 24 de março de 2027: 50 palavras conhecidas');
    await user.keyboard('{ArrowLeft}');
    expect(within(words).getByRole('status').textContent).toBe('terça, 23 de março de 2027: 40 palavras conhecidas');
    expect(within(words).getByRole('table').textContent).toContain('50 palavras conhecidas');
    expect(getProgress).not.toHaveBeenCalled();
  });

  it('com o histórico mais novo que o período, diz desde quando; com um dia só, o número', async () => {
    getProgress.mockResolvedValue(progressData({ words: { now: 7, percent: 10, series: [{ day: TODAY, known: 7 }] } }));
    await renderProgress();
    const words = await block('Palavras conhecidas');
    expect(words.textContent).toContain('histórico desde 24 mar 2027');
    expect(words.textContent).toContain('7A curva aparece a partir do segundo dia de histórico.');
    expect(within(words).queryByRole('group')).toBeNull();
  });

  it('os cards mostram respostas do período, acerto e maduros', async () => {
    getProgress.mockResolvedValue(
      progressData({
        cards: { total: 430, mature: 146 },
        days: [{ ...day(0, 600), answers: 9, firsts: 8, correct: 6 }],
      }),
    );
    await renderProgress();
    const cards = await block('Cards');
    expect(cards.textContent).toContain('respostas por dia');
    expect(within(cards).getByRole('table').textContent).toContain('9 respostas');
    expect(
      within(within(cards).getByRole('list', { name: 'Resumo dos cards' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['75%de acerto no período', '146 / 430cards maduros hoje']);
  });

  it('cards sem resposta no período mostram os maduros e nenhum eixo', async () => {
    getProgress.mockResolvedValue(progressData({ cards: { total: 3, mature: 1 } }));
    await renderProgress();
    const cards = await block('Cards');
    expect(cards.textContent).toContain('Nenhuma resposta neste período.');
    expect(cards.textContent).toContain('1 / 3');
    expect(within(cards).queryByRole('group')).toBeNull();
  });

  it('os mais ouvidos levam ao Detalhe; do sexto em diante somem no celular', async () => {
    const list = [9, 8, 7, 6, 5, 4, 3].map((listens, index) => topText(index + 1, listens));
    getProgress.mockResolvedValue(progressData({ top: { '7d': [], '30d': list, '90d': [], tudo: [] } }));
    const { user } = await renderProgress();
    const top = await block('Textos mais ouvidos');
    const links = within(top).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(list.map((item) => `/textos/${item.textId}`));
    expect(links[0]?.textContent).toBe('001Texto 1Praticando9 escutas');
    expect(
      within(top)
        .getAllByRole('listitem')
        .map((item) => item.className.includes('max-desk:hidden')),
    ).toEqual([false, false, false, false, false, true, true]);
    // O período escolhe a lista.
    await user.click(screen.getByRole('button', { name: '7d' }));
    expect(top.textContent).toContain('Nenhum áudio ouvido neste período.');
  });

  it('sem palavra, card nem escuta, cada bloco diz o que falta', async () => {
    getProgress.mockResolvedValue(progressData({ words: { now: 0, percent: null, series: [] } }));
    const { container } = await renderProgress();
    expect((await block('Palavras conhecidas')).textContent).toContain('Nenhuma palavra marcada ainda.');
    expect((await block('Cards')).textContent).toContain('Nenhuma resposta ainda.');
    expect((await block('Textos mais ouvidos')).textContent).toContain('Nenhum áudio ouvido neste período.');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('estudo de menos de um minuto não sai como "0min"; sem estudo nenhum, sai', async () => {
    getProgress.mockResolvedValue(progressData({ days: [day(0, 45)] }));
    await renderProgress();
    expect(tile('Tempo de estudo').textContent).toContain('menos de 1min');
    for (const name of ['Tempo de estudo', 'Dias estudados']) {
      expect(within(panel(name)).getByRole('table').textContent).toContain('menos de 1min');
    }
    cleanup();
    getProgress.mockResolvedValue(progressData({ days: [] }));
    await renderProgress();
    expect(tile('Tempo de estudo').textContent).toContain('0min');
    expect(tile('Tempo de estudo').textContent).not.toContain('menos de');
  });

  it('os textos por fase mostram a contagem e a parte de cada uma', async () => {
    await renderProgress();
    const rows = within(panel('Textos por fase'))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(rows).toEqual(['Novo250%', 'Desvendando125%', 'Praticando00%', 'Dominando00%', 'Concluído125%']);
    // Só o Concluído é listrado.
    expect(panel('Textos por fase').querySelectorAll('[data-hatch]')).toHaveLength(1);
  });
});
