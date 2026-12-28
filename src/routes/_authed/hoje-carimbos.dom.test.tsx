// Os carimbos na Hoje, montada pela rota de verdade (spec 3.2, C-07 e C-10).
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AchievementsData, EarnedAchievement } from '@/domain/achievements';
import { goalPanel, type TodayData } from '@/domain/today';
import { renderToday, todayData } from '@/features/today/today-test-utils';
import { MAIN_CONTENT_ID } from '@/shared/components/mini-player';
import { axeViolations } from '@/shared/lib/test/axe';

const today = vi.hoisted(() => ({ getToday: vi.fn() }));
const stamps = vi.hoisted(() => ({ syncAchievements: vi.fn(), claimAchievements: vi.fn() }));
vi.mock('@/features/today/today.server', () => today);
vi.mock('@/features/achievements/achievements.server', () => stamps);
// Só o estado do player que a janela olha; sem ele, o de verdade.
const player = vi.hoisted(() => ({ state: null as null | { playlist: object; status: string } }));
vi.mock('@/shared/audio/use-player', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/audio/use-player')>();
  const real = actual.usePlayerState;
  return {
    ...actual,
    usePlayerState: () => {
      const state = real();
      return player.state ?? state;
    },
  };
});

const stamp = (key: string, day: string, seen = false): EarnedAchievement => ({ key, day, seen });

function achievements(earned: EarnedAchievement[]): AchievementsData {
  const progress = {
    texts: 3,
    listens: 60,
    audioMs: 3_600_000,
    words: 412,
    streak: 2,
    answers: 0,
    answerDays: 0,
  };
  return { status: 'ok', earned, progress };
}

// A memória do módulo e do aparelho atravessa testes: cada um com a sua conta.
let account = 0;
let userId = '';

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const dialog = () => screen.queryByRole('dialog');

async function open(earned: EarnedAchievement[], value: TodayData = todayData()) {
  today.getToday.mockResolvedValue(value);
  stamps.syncAchievements.mockResolvedValue(achievements(earned));
  const rendered = await renderToday(
    new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }),
    // Com um link dentro, como a tela de verdade: o foco é do conteúdo, não do primeiro link dele.
    <main id={MAIN_CONTENT_ID} tabIndex={-1}>
      <a href="/textos">primeiro link</a>
    </main>,
    userId,
  );
  await settle();
  return rendered;
}

async function settle() {
  for (let round = 0; round < 3; round += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: os pedaços chegam em cadeia
    await act(() => vi.dynamicImportSettled());
    await wait(100);
  }
}

beforeEach(() => {
  account += 1;
  userId = `carimbos-${account}`;
  window.localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(Date.parse('2026-12-09T15:00:00.000Z'));
  stamps.claimAchievements.mockImplementation(({ data }: { data: { keys: string[] } }) =>
    Promise.resolve({ status: 'ok', claimed: data.keys }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  stamps.claimAchievements.mockReset();
  player.state = null;
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

describe('C-07: a janela do carimbo novo', () => {
  it('vários de uma vez abrem uma janela só, com o mais recente; fechar devolve o foco ao conteúdo', async () => {
    await open([stamp('texts-1', '2026-12-01'), stamp('words-100', '2026-12-08'), stamp('cards-1', '2026-12-02')]);
    const window_ = within(screen.getByRole('dialog', { name: 'Carimbo novo: Cem palavras' }));
    expect(window_.getByText('e mais 2 carimbos')).toBeTruthy();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(await axeViolations(document.body)).toEqual([]);
    expect(stamps.claimAchievements).toHaveBeenCalledTimes(1);
    fireEvent.click(window_.getByRole('button', { name: 'Continuar' }));
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement?.id).toBe(MAIN_CONTENT_ID);
  });

  it('Esc fecha, e o que outro aparelho já levou não abre', async () => {
    stamps.claimAchievements.mockResolvedValueOnce({ status: 'ok', claimed: [] });
    await open([stamp('texts-1', '2026-12-01')]);
    expect(dialog()).toBeNull();
    expect(document.querySelector('a[href="/conquistas"]')?.textContent).toBe('Conquistas');
    cleanup();
    userId = `${userId}-esc`;
    await open([stamp('texts-1', '2026-12-01')]);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement?.id).toBe(MAIN_CONTENT_ID);
  });

  it('"Ver conquistas" da janela leva à tela, sem largar o foco no body', async () => {
    const { router } = await open([stamp('texts-1', '2026-12-01')]);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Ver conquistas' }));
    await settle();
    expect(router.state.location.pathname).toBe('/conquistas');
    expect(dialog()).toBeNull();
    expect(document.activeElement?.id).toBe(MAIN_CONTENT_ID);
  });

  it('com a aba escondida não marca visto; ao voltar, abre', async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await open([stamp('texts-1', '2026-12-01')]);
    expect(stamps.claimAchievements).not.toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    fireEvent(document, new Event('visibilitychange'));
    await settle();
    expect(dialog()).toBeTruthy();
  });

  it('não abre sobre outra janela', async () => {
    const other = document.body.appendChild(document.createElement('div'));
    other.setAttribute('role', 'dialog');
    await open([stamp('texts-1', '2026-12-01')]);
    expect(stamps.claimAchievements).not.toHaveBeenCalled();
    other.remove();
  });

  it('não abre com uma playlist tocando', async () => {
    player.state = { playlist: {}, status: 'playing' };
    await open([stamp('texts-1', '2026-12-01')]);
    expect(dialog()).toBeNull();
    expect(stamps.claimAchievements).not.toHaveBeenCalled();
  });

  it('a faixa da meta vem antes', async () => {
    const done = todayData(
      goalPanel([{ day: '2026-12-09', seconds: 25 * 60 }], { current: 20, changes: [] }, '2026-12-09'),
    );
    await open([stamp('texts-1', '2026-12-01')], done);
    expect(screen.getByText('Meta de hoje batida')).toBeTruthy();
    expect(stamps.claimAchievements).not.toHaveBeenCalled();
    await wait(4200);
    await settle();
    expect(screen.queryByText('Meta de hoje batida')).toBeNull();
    expect(dialog()).toBeTruthy();
  });

  it('montagem dupla e sair antes da resposta não perdem o carimbo', async () => {
    let answer = () => {};
    stamps.claimAchievements.mockImplementation(
      ({ data }: { data: { keys: string[] } }) =>
        new Promise((resolve) => {
          answer = () => resolve({ status: 'ok', claimed: data.keys });
        }),
    );
    await open([stamp('texts-1', '2026-12-01')]);
    cleanup();
    await act(async () => answer());
    // Na volta o servidor já diz que foi visto.
    await open([stamp('texts-1', '2026-12-01', true)]);
    expect(screen.getByRole('dialog', { name: 'Carimbo novo: Primeiro texto concluído' })).toBeTruthy();
    expect(stamps.claimAchievements).toHaveBeenCalledTimes(1);
  });

  it('em StrictMode pede uma vez e mostra', async () => {
    today.getToday.mockResolvedValue(todayData());
    stamps.syncAchievements.mockResolvedValue(achievements([stamp('texts-1', '2026-12-01')]));
    const { StampWindow } = await import('@/features/achievements/stamp-window');
    const { render } = await import('@testing-library/react');
    const { QueryClientProvider } = await import('@tanstack/react-query');
    const { RouterContextProvider } = await import('@tanstack/react-router');
    const { router } = await open([stamp('texts-1', '2026-12-01', true)]);
    cleanup();
    stamps.syncAchievements.mockResolvedValue(achievements([stamp('texts-1', '2026-12-01')]));
    render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <RouterContextProvider router={router}>
            <StampWindow userId={`${userId}-strict`} bandClear />
          </RouterContextProvider>
        </QueryClientProvider>
      </StrictMode>,
    );
    await settle();
    expect(stamps.claimAchievements).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeTruthy();
  });
});

describe('D17 e C-10: os cartões e o ponto', () => {
  const card = (name: string) => screen.queryByRole('region', { name });

  it('com carimbos: o último e o rumo ao próximo, e o ponto enquanto há um por mostrar', async () => {
    const other = document.body.appendChild(document.createElement('div'));
    other.setAttribute('role', 'alertdialog');
    const { container } = await open([stamp('texts-1', '2026-12-01'), stamp('words-100', '2026-11-20', true)]);
    other.remove();
    expect(within(card('Último carimbo') as HTMLElement).getByText('01 dez 2026')).toBeTruthy();
    const next = within(card('Rumo ao próximo carimbo') as HTMLElement);
    expect(card('Rumo ao próximo carimbo')?.textContent).toContain('412 / 500 palavras conhecidas');
    expect(next.queryByRole('link')).toBeNull();
    expect(screen.getByRole('link', { name: /Conquistas.*há carimbo novo/ })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('conta sem carimbo: só o rumo, com o link; sem ponto', async () => {
    await open([]);
    expect(card('Último carimbo')).toBeNull();
    expect(
      within(card('Rumo ao próximo carimbo') as HTMLElement).getByRole('link', { name: 'Ver conquistas' }),
    ).toBeTruthy();
    expect(screen.queryByText(/há carimbo novo/)).toBeNull();
  });

  it('a leitura dos carimbos falha: a Hoje segue, sem cartões nem janela', async () => {
    today.getToday.mockResolvedValue(todayData());
    stamps.syncAchievements.mockRejectedValue(new Error('sem rede'));
    await renderToday(new QueryClient(), null, userId);
    await settle();
    expect(screen.getByRole('heading', { name: 'Hoje', level: 1 })).toBeTruthy();
    expect(card('Rumo ao próximo carimbo')).toBeNull();
    expect(dialog()).toBeNull();
    expect(screen.getByRole('link', { name: 'Conquistas' })).toBeTruthy();
  });

  it('o pedido de "visto" falha: não abre', async () => {
    stamps.claimAchievements.mockRejectedValue(new Error('sem rede'));
    await open([stamp('texts-1', '2026-12-01')]);
    expect(dialog()).toBeNull();
    expect(screen.getByRole('link', { name: /há carimbo novo/ })).toBeTruthy();
  });
});
