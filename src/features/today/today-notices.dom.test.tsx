import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goalPanel, type TodayData } from '@/domain/today';
import { axeViolations } from '@/shared/lib/test/axe';
import { renderToday, todayData } from './today-test-utils';

const server = vi.hoisted(() => ({ getToday: vi.fn() }));
vi.mock('./today.server', () => server);

const TODAY = '2026-12-09';
// Recife é UTC-3: 20h no fuso de Ajustes.
const EIGHT_PM = Date.parse('2026-12-09T23:00:00.000Z');

// `streak` dias batidos até ontem, mais os minutos de hoje.
function data(streak: number, minutes: number, overrides: Partial<TodayData> = {}): TodayData {
  const days = Array.from({ length: streak }, (_, index) => ({
    day: new Date(Date.parse(`${TODAY}T00:00:00Z`) - (index + 1) * 86_400_000).toISOString().slice(0, 10),
    seconds: 25 * 60,
  }));
  return todayData({
    ...goalPanel([...days, { day: TODAY, seconds: minutes * 60 }], { current: 20, changes: [] }, TODAY),
    ...overrides,
  });
}

const review = { items: [{ textId: 't8', number: 8, variantId: 'v8', durationMs: 60_000 }], playbackRate: 1 };

// A memória do aparelho vive no módulo: cada teste usa a sua conta.
let account = 0;
let userId = '';

async function open(value: TodayData) {
  server.getToday.mockResolvedValue(value);
  const rendered = await renderToday(
    new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }),
    null,
    userId,
  );
  // O pedaço dos avisos chega por `import()`.
  await act(() => vi.dynamicImportSettled());
  // A faixa espera dois quadros depois de a região montar.
  await wait(50);
  return rendered;
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const banner = () => screen.queryByText('Meta de hoje batida');
const risk = () => screen.queryByRole('region', { name: 'Ofensiva em risco' });

beforeEach(() => {
  account += 1;
  userId = `conta-${account}`;
  window.localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(EIGHT_PM);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('C-03: a faixa da meta batida', () => {
  it('é anunciada, não toma o foco e some em 4 s', async () => {
    await open(data(12, 20));
    const status = banner()?.closest('[role=status]');
    expect(status?.textContent).toContain('20 min · ofensiva: 13 dias');
    expect(status?.className).toContain('fixed');
    expect(document.activeElement).toBe(document.body);
    await wait(3000);
    expect(banner()).toBeTruthy();
    await wait(1200);
    expect(banner()).toBeNull();
  });

  it('a região de anúncio existe vazia antes de o texto entrar', async () => {
    server.getToday.mockResolvedValue(data(1, 20));
    let empty = false;
    const observer = new MutationObserver(() => {
      if (document.querySelector('[role=status].fixed')?.textContent === '') empty = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await open(data(1, 20));
    observer.disconnect();
    expect(empty).toBe(true);
    expect(banner()).toBeTruthy();
  });

  it('com a aba escondida não gasta a marca do dia: aparece quando a pessoa volta', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await open(data(1, 20));
    await wait(10_000);
    expect(banner()).toBeNull();
    expect(window.localStorage.getItem(`hoje:meta-batida:${userId}`)).toBeNull();
    visibility.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    await wait(50);
    expect(banner()).toBeTruthy();
    expect(window.localStorage.getItem(`hoje:meta-batida:${userId}`)).toBe(TODAY);
  });

  it('uma vez por dia no aparelho', async () => {
    await open(data(1, 20));
    expect(banner()).toBeTruthy();
    cleanup();
    await open(data(1, 20));
    expect(banner()).toBeNull();
  });

  it('meta por bater: sem faixa', async () => {
    await open(data(1, 19));
    expect(banner()).toBeNull();
  });

  it('armazenamento lançando: aparece uma vez por carregamento', async () => {
    const boom = () => {
      throw new Error('bloqueado');
    };
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(boom);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(boom);
    await open(data(1, 20));
    expect(banner()).toBeTruthy();
    cleanup();
    await open(data(1, 20));
    expect(banner()).toBeNull();
  });
});

describe('C-04: ofensiva em risco', () => {
  it('19h59 não avisa; dando 20h com a tela aberta, avisa sem reler', async () => {
    vi.setSystemTime(EIGHT_PM - 60_000);
    await open(data(2, 12, { review }));
    expect(risk()).toBeNull();
    await wait(70_000);
    expect(risk()).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Faltam 8 minutos para manter a sequência.' })).toBeTruthy();
    expect(server.getToday).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ofensiva de 1', 1, 12],
    ['meta batida', 5, 20],
  ])('%s: sem aviso', async (_, streak, minutes) => {
    await open(data(streak, minutes));
    expect(risk()).toBeNull();
  });

  it('um minuto, no singular', async () => {
    await open(data(2, 19));
    expect(screen.getByRole('heading', { name: 'Falta 1 minuto para manter a sequência.' })).toBeTruthy();
  });

  it('com concluídos, o botão é o da revisão', async () => {
    await open(data(2, 12, { review }));
    const region = within(risk() as HTMLElement);
    expect(region.getByRole('button', { name: 'Ouvir 8 min' })).toBeTruthy();
    expect(region.queryByRole('link')).toBeNull();
  });

  it('sem concluídos, o botão é o do destaque', async () => {
    await open(data(2, 12));
    const region = within(risk() as HTMLElement);
    expect(region.getByRole('link', { name: 'Praticar' }).getAttribute('href')).toBe('/textos/t1/praticar');
    expect(region.queryByRole('button', { name: /Ouvir/ })).toBeNull();
  });

  it('sem os dois, só o texto e "Hoje não"', async () => {
    await open(data(2, 12, { focus: null }));
    const region = within(risk() as HTMLElement);
    expect(region.queryByRole('link')).toBeNull();
    expect(region.getAllByRole('button').map((button) => button.textContent)).toEqual(['Hoje não']);
  });

  it('"Hoje não" esconde até o dia seguinte naquele aparelho', async () => {
    await open(data(2, 12));
    fireEvent.click(screen.getByRole('button', { name: 'Hoje não' }));
    expect(risk()).toBeNull();
    cleanup();
    await open(data(2, 12));
    expect(risk()).toBeNull();
  });

  it('armazenamento lançando: "Hoje não" ainda vale', async () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('cheio');
    });
    await open(data(2, 12));
    fireEvent.click(screen.getByRole('button', { name: 'Hoje não' }));
    cleanup();
    await open(data(2, 12));
    expect(risk()).toBeNull();
  });

  it('some quando a releitura traz a meta batida', async () => {
    const { queryClient } = await open(data(2, 12));
    expect(risk()).toBeTruthy();
    server.getToday.mockResolvedValue(data(2, 20));
    await act(() => queryClient.invalidateQueries({ queryKey: ['today'] }));
    await wait(100);
    expect(risk()).toBeNull();
    expect(banner()).toBeTruthy();
  });

  it('meta batida com o foco no aviso: o foco vai para o conteúdo, não para o body', async () => {
    const main = document.createElement('main');
    main.id = 'conteudo';
    main.tabIndex = -1;
    document.body.append(main);
    const { queryClient } = await open(data(2, 12, { review }));
    act(() => screen.getByRole('button', { name: 'Ouvir 8 min' }).focus());
    server.getToday.mockResolvedValue(data(2, 20, { review }));
    await act(() => queryClient.invalidateQueries({ queryKey: ['today'] }));
    await wait(100);
    expect(risk()).toBeNull();
    expect(document.activeElement).toBe(main);
    main.remove();
  });

  it('não tem violação de axe', async () => {
    const { container } = await open(data(2, 12, { review }));
    vi.useRealTimers();
    expect(await axeViolations(container)).toEqual([]);
  });
});
