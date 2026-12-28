import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { TodaySkeleton } from './today-states';
import { focusText, other, renderToday, todayData } from './today-test-utils';

const server = vi.hoisted(() => ({ getToday: vi.fn() }));
vi.mock('./today.server', () => server);

const bar = () => screen.getByRole('progressbar', { name: 'Meta do dia' }) as HTMLProgressElement;
const href = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href');

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('C-01/C-08: meta e data', () => {
  it('mostra os minutos, o que falta e a barra, com a data no fuso de Ajustes', async () => {
    server.getToday.mockResolvedValue(todayData({ minutes: 14, goalMinutes: 20 }));
    await renderToday();
    expect(screen.getByText('Quarta · 9 de dezembro')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toBeTruthy();
    expect(screen.getByText('faltam 6 min')).toBeTruthy();
    expect(screen.getByText(/^14/).textContent).toContain('/ 20 min');
    expect([bar().value, bar().max]).toEqual([14, 20]);
  });

  it('meta batida mostra o aviso e a barra cheia, sem "faltam"', async () => {
    server.getToday.mockResolvedValue(todayData({ minutes: 23, goalMinutes: 20 }));
    await renderToday();
    expect(screen.getByText('Meta do dia batida')).toBeTruthy();
    expect(screen.queryByText(/faltam/)).toBeNull();
    expect([bar().value, bar().max]).toEqual([20, 20]);
    expect(screen.getByText(/^23/).textContent).toContain('/ 20 min');
  });
});

describe('C-02/C-03: o destaque', () => {
  it('Continuar mostra número, fase, escutas, duração e frases, e o botão abre o modo da fase', async () => {
    server.getToday.mockResolvedValue(todayData());
    await renderToday();
    expect(screen.getByRole('heading', { level: 2, name: 'Continuar' })).toBeTruthy();
    expect(screen.getByText('#001 · Praticando · 23 escutas')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Oliver Grant' })).toBeTruthy();
    expect(screen.getByText('0:36 · 20 frases')).toBeTruthy();
    expect(href('Praticar')).toBe('/textos/t1/praticar');
  });

  it.each([
    ['unraveling', 'Desvendar', '/textos/t1/desvendar'],
    ['mastering', 'Dominar', '/textos/t1/dominar'],
  ] as const)('texto em %s leva ao modo %s', async (phase, label, path) => {
    server.getToday.mockResolvedValue(todayData({ focus: { kind: 'continue', text: focusText({ phase }) } }));
    await renderToday();
    expect(href(label)).toBe(path);
  });

  it('sem estudo nenhum vira "Começar" com o botão Desvendar', async () => {
    server.getToday.mockResolvedValue(
      todayData({
        minutes: 0,
        focus: { kind: 'start', text: focusText({ phase: 'new', listens: 0, durationMs: null, number: 3 }) },
      }),
    );
    await renderToday();
    expect(screen.getByRole('heading', { level: 2, name: 'Começar' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Continuar' })).toBeNull();
    expect(screen.getByText('#003 · Novo · 0 escutas')).toBeTruthy();
    expect(screen.getByText('20 frases')).toBeTruthy();
    expect(href('Desvendar')).toBe('/textos/t1/desvendar');
  });

  it('sem nenhum texto convida a cadastrar o primeiro, com a meta visível', async () => {
    server.getToday.mockResolvedValue(todayData({ minutes: 0, hasTexts: false, focus: null }));
    await renderToday();
    expect(screen.getByText('Cadastre seu primeiro texto')).toBeTruthy();
    expect(href('Novo texto')).toBe('/textos/novo');
    expect(screen.getByText('faltam 20 min')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Continuar' })).toBeNull();
  });

  it('só concluídos ou arquivados: sem destaque, sem convite, com a meta e a revisão', async () => {
    server.getToday.mockResolvedValue(
      todayData({
        focus: null,
        review: { items: [{ textId: 't9', number: 9, variantId: 'v9', durationMs: 60_000 }], playbackRate: 1 },
      }),
    );
    await renderToday();
    expect(screen.queryByRole('heading', { name: /Continuar|Começar/ })).toBeNull();
    expect(screen.queryByText('Cadastre seu primeiro texto')).toBeNull();
    expect(screen.getByText('faltam 6 min')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Revisar ouvindo' })).toBeTruthy();
  });
});

describe('C-04: outros em andamento', () => {
  it('cada linha leva número, fase e escutas; a linha abre o Detalhe e o círculo abre o modo da fase', async () => {
    server.getToday.mockResolvedValue(todayData({ others: [other(2, 'unraveling', 2), other(9, 'mastering', 41)] }));
    await renderToday();
    const list = screen.getByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const second = within(rows[1] as HTMLElement);
    expect(second.getByText('009')).toBeTruthy();
    expect(second.getByText('Dominando')).toBeTruthy();
    expect(second.getByText('41 escutas')).toBeTruthy();
    expect(second.getByRole('link', { name: 'Texto 9' }).getAttribute('href')).toBe('/textos/t9');
    expect(second.getByRole('link', { name: 'Dominar Texto 9' }).getAttribute('href')).toBe('/textos/t9/dominar');
    expect(
      within(rows[0] as HTMLElement)
        .getByRole('link', { name: 'Desvendar Texto 2' })
        .getAttribute('href'),
    ).toBe('/textos/t2/desvendar');
  });

  it('sem outros a seção não aparece', async () => {
    server.getToday.mockResolvedValue(todayData({ others: [] }));
    await renderToday();
    expect(screen.queryByRole('heading', { name: 'Outros em andamento' })).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('C-05: o cartão Revisar ouvindo', () => {
  const review = {
    items: [
      { textId: 't8', number: 8, variantId: 'v8', durationMs: 60_000 },
      { textId: 't9', number: 9, variantId: 'v9', durationMs: 90_000 },
    ],
    playbackRate: 1,
  };

  it('conta os tocáveis e abre Ouvir com o critério na URL', async () => {
    server.getToday.mockResolvedValue(todayData({ review }));
    await renderToday();
    expect(screen.getByText('2 textos · 3 min · embaralhado')).toBeTruthy();
    expect(href('Concluídos')).toBe('/ouvir?fases=concluido');
  });

  it('sem concluídos tocáveis o cartão some', async () => {
    server.getToday.mockResolvedValue(todayData({ review: null }));
    await renderToday();
    expect(screen.queryByRole('heading', { name: 'Revisar ouvindo' })).toBeNull();
  });
});

describe('4.1 C-03 e C-06: cards de hoje e texto novo', () => {
  const fresh = {
    textId: 't14',
    number: 14,
    title: 'O café da esquina',
    phase: 'new' as const,
    sentenceCount: 14,
    durationMs: 52_000,
  };
  const review = { items: [{ textId: 't9', number: 9, variantId: 'v9', durationMs: 60_000 }], playbackRate: 1 };
  const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

  it('número, divisão e o botão que abre a revisão sem escopo', async () => {
    server.getToday.mockResolvedValue(todayData({ cards: { newCount: 4, reviewCount: 8 } }));
    await renderToday();
    expect(screen.getByRole('heading', { level: 3, name: 'cards para hoje' })).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('4 novos · 8 revisões')).toBeTruthy();
    expect(href('Revisar')).toBe('/cards/revisar');
  });

  it.each([
    [{ newCount: 0, reviewCount: 1 }, 'card para hoje', '1 revisão'],
    [{ newCount: 1, reviewCount: 0 }, 'card para hoje', '1 novo'],
    [{ newCount: 120, reviewCount: 0 }, 'cards para hoje', '120 novos'],
  ])('%o: singular, plural e sem a parte vazia', async (cards, name, detail) => {
    server.getToday.mockResolvedValue(todayData({ cards }));
    await renderToday();
    expect(screen.getByRole('heading', { level: 3, name })).toBeTruthy();
    expect(screen.getByText(detail)).toBeTruthy();
  });

  it('sem card para hoje e sem texto novo, as duas seções não aparecem', async () => {
    server.getToday.mockResolvedValue(todayData({ cards: null, fresh: null, others: [other(2, 'unraveling')] }));
    await renderToday();
    expect(headings()).toEqual(['Continuar', 'Outros em andamento']);
    expect(screen.queryByRole('link', { name: 'Revisar' })).toBeNull();
  });

  it('a linha do texto novo leva número, duração e frases; abre o Detalhe e o modo da fase', async () => {
    server.getToday.mockResolvedValue(todayData({ fresh }));
    await renderToday();
    expect(screen.getByText('014')).toBeTruthy();
    expect(screen.getByText('0:52 · 14 frases')).toBeTruthy();
    expect(href('O café da esquina')).toBe('/textos/t14');
    expect(href('Desvendar O café da esquina')).toBe('/textos/t14/desvendar');
  });

  it('texto novo sem áudio mostra só as frases', async () => {
    server.getToday.mockResolvedValue(todayData({ fresh: { ...fresh, durationMs: null } }));
    await renderToday();
    expect(screen.getByText('14 frases')).toBeTruthy();
  });

  it('a ordem: destaque, cards, texto novo, outros e revisão ouvindo, sem violações', async () => {
    server.getToday.mockResolvedValue(
      todayData({ cards: { newCount: 4, reviewCount: 8 }, fresh, others: [other(2, 'unraveling')], review }),
    );
    const { container } = await renderToday();
    expect(headings()).toEqual(['Continuar', 'Revisar cards', 'Começar', 'Outros em andamento', 'Revisar ouvindo']);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('só concluídos: cards e revisão ouvindo, sem "Começar"', async () => {
    server.getToday.mockResolvedValue(todayData({ focus: null, cards: { newCount: 0, reviewCount: 1 }, review }));
    await renderToday();
    expect(headings()).toEqual(['Revisar cards', 'Revisar ouvindo']);
  });

  it('nenhum texto estudado: "Começar" aparece uma vez, no destaque', async () => {
    server.getToday.mockResolvedValue(todayData({ focus: { kind: 'start', text: focusText() }, fresh: null }));
    await renderToday();
    expect(headings()).toEqual(['Começar']);
  });

  it('a seção que some com o foco dentro leva o foco ao conteúdo, não ao body', async () => {
    server.getToday.mockResolvedValueOnce(todayData({ cards: { newCount: 1, reviewCount: 0 }, fresh }));
    const main = <main id="conteudo" tabIndex={-1} />;
    const { queryClient } = await renderToday(undefined, main);
    for (const [name, next] of [
      ['Revisar', { fresh }],
      ['Desvendar O café da esquina', {}],
    ] as const) {
      screen.getByRole('link', { name }).focus();
      server.getToday.mockResolvedValueOnce(todayData(next));
      // biome-ignore lint/performance/noAwaitInLoops: uma releitura por vez
      await act(() => queryClient.invalidateQueries({ queryKey: ['today'] }));
      await waitFor(() => expect(screen.queryByRole('link', { name })).toBeNull());
      expect((document.activeElement as HTMLElement).id).toBe('conteudo');
    }
  });
});

describe('C-07: carregando e falha', () => {
  it('enquanto lê, o esqueleto com o título e o status ocupado', async () => {
    const router = createRouter({
      routeTree: createRootRoute({ component: TodaySkeleton }),
      history: createMemoryHistory(),
    });
    await router.load();
    const { container } = render(<RouterProvider router={router} />);
    // Sem a casca não há outro caminho para o Progresso e os Ajustes no celular: já estão no esqueleto.
    expect(screen.getByRole('link', { name: 'Progresso' }).getAttribute('href')).toBe('/progresso');
    expect(screen.getByRole('link', { name: 'Ajustes' }).getAttribute('href')).toBe('/ajustes');
    expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Carregando a Hoje' }).getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('[style]')).toBeNull();
  });

  it('falha ao abrir (sem dado): a falha com "Tentar de novo", que lê de novo', async () => {
    server.getToday.mockRejectedValueOnce(new Error('rede'));
    server.getToday.mockResolvedValue(todayData());
    const user = userEvent.setup();
    await renderToday();
    expect(await screen.findByText('Não foi possível carregar')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('faltam 6 min')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar')).toBeNull();
  });

  it('falha ao atualizar mantém o conteúdo com o aviso no topo; o botão lê de novo e o aviso some', async () => {
    server.getToday.mockResolvedValueOnce(todayData({ minutes: 14 }));
    const user = userEvent.setup();
    const { queryClient } = await renderToday();
    expect(screen.getByText('faltam 6 min')).toBeTruthy();

    server.getToday.mockRejectedValueOnce(new Error('rede'));
    await act(() => queryClient.invalidateQueries({ queryKey: ['today'] }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Não foi possível carregar')).toBeTruthy();
    expect(screen.getByText('faltam 6 min')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Oliver Grant' })).toBeTruthy();

    server.getToday.mockResolvedValueOnce(todayData({ minutes: 15 }));
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('faltam 5 min')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a resposta velha, que chega depois, não sobrescreve a nova', async () => {
    server.getToday.mockResolvedValueOnce(todayData({ minutes: 14 }));
    const { queryClient } = await renderToday(new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }));
    const slow = deferred<ReturnType<typeof todayData>>();
    server.getToday.mockReturnValueOnce(slow.promise);
    server.getToday.mockResolvedValueOnce(todayData({ minutes: 16 }));
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: ['today'] });
      void queryClient.invalidateQueries({ queryKey: ['today'] });
    });
    expect(await screen.findByText('faltam 4 min')).toBeTruthy();
    await act(async () => slow.resolve(todayData({ minutes: 14 })));
    expect(screen.getByText('faltam 4 min')).toBeTruthy();
    expect(screen.queryByText('faltam 6 min')).toBeNull();
  });
});

describe('C-09: acessibilidade', () => {
  it('a tela cheia não tem violação de axe', async () => {
    server.getToday.mockResolvedValue(
      todayData({
        others: [other(2, 'unraveling'), other(9, 'mastering')],
        review: { items: [{ textId: 't8', number: 8, variantId: 'v8', durationMs: 60_000 }], playbackRate: 1 },
      }),
    );
    const { container } = await renderToday();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem texto e com a meta batida também passa', async () => {
    server.getToday.mockResolvedValue(todayData({ minutes: 23, hasTexts: false, focus: null }));
    const { container } = await renderToday();
    expect(await axeViolations(container)).toEqual([]);
  });
});
