import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Phase } from '@/domain/texts';
import { axeViolations } from '@/shared/lib/test/axe';

const server = vi.hoisted(() => ({ changeStudyPhase: vi.fn() }));
vi.mock('./study.server', () => server);
const { EndPanel } = await import('./unravel-end');

// O que a releitura do texto muda por fora: a fase, e se o painel continua montado.
let view: { phase: Phase; shown: boolean };
const listeners = new Set<() => void>();
const show = (next: Partial<typeof view>) =>
  act(() => {
    view = { ...view, ...next };
    for (const listener of listeners) listener();
  });
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function Screen({ hasAudio }: { hasAudio: boolean }) {
  const { phase, shown } = useSyncExternalStore(subscribe, () => view);
  return shown ? (
    <EndPanel
      total={3}
      textId="t1"
      variante="v2"
      phase={phase}
      hasAudio={hasAudio}
      onAgain={() => undefined}
      headingRef={createRef()}
    />
  ) : (
    <p>fora do fim</p>
  );
}

async function open(phase: Phase, { hasAudio = true } = {}) {
  view = { phase, shown: true };
  const root = createRootRoute({ component: Outlet });
  const route = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component, validateSearch: (search) => search });
  const router = createRouter({
    routeTree: root.addChildren([
      route('/textos/$textId/desvendar', () => <Screen hasAudio={hasAudio} />),
      route('/textos/$textId/praticar', () => <p>tela do Praticar</p>),
      route('/textos/$textId', () => null),
      route('/textos/$textId/editar', () => null),
    ]),
    history: createMemoryHistory({ initialEntries: ['/textos/t1/desvendar?variante=v2'] }),
  });
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { level: 2 });
  return { router, container };
}

const submit = () => screen.getByRole('button', { name: 'Mudar para Praticar' });
const radio = (value: number) => screen.getByRole<HTMLInputElement>('radio', { name: new RegExp(`^${value}%`) });
const sent = () => server.changeStudyPhase.mock.calls.map(([call]) => call.data);
const inPractice = () => screen.findByText('tela do Praticar');
const disabled = (element: Element) => element.getAttribute('aria-disabled') === 'true';
const described = (element: Element) =>
  document.getElementById(element.getAttribute('aria-describedby') ?? '')?.textContent;

beforeEach(() => {
  server.changeStudyPhase.mockReset();
  server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
});
afterEach(cleanup);

describe('4.2: fim do Desvendar em "Novo" ou "Desvendando"', () => {
  it('sem escolha o botão está desligado, com o motivo, e não envia', async () => {
    const user = userEvent.setup();
    const { container } = await open('unraveling');
    expect(screen.getByRole('radiogroup', { name: 'Quanto você entende lendo?' })).toBeTruthy();
    expect(disabled(submit())).toBe(true);
    expect(described(submit())).toBe('Escolha quanto você entende.');
    await user.click(submit());
    expect(sent()).toEqual([]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('avaliar grava a fase e abre o Praticar na mesma variante, sem empilhar', async () => {
    const user = userEvent.setup();
    const { router } = await open('unraveling');
    const length = router.history.length;
    await user.click(radio(80));
    expect(screen.queryByText('Escolha quanto você entende.')).toBeNull();
    await user.click(submit());
    await inPractice();
    expect(sent()).toEqual([
      expect.objectContaining({ fromPhase: 'unraveling', toPhase: 'practicing', selfAssessment: 80 }),
    ]);
    expect(sent()[0]).not.toHaveProperty('unraveling');
    expect(router.state.location.search).toEqual({ variante: 'v2' });
    expect(router.history.length).toBe(length);
  });

  it('de "Novo" vai o ID da passagem por "Desvendando"', async () => {
    const user = userEvent.setup();
    await open('new');
    await user.click(radio(95));
    await user.click(submit());
    await inPractice();
    const [data] = sent();
    expect(data).toMatchObject({ fromPhase: 'new', toPhase: 'practicing', selfAssessment: 95 });
    expect(data.unraveling.id).toMatch(/-7/);
    expect(data.unraveling.id).not.toBe(data.id);
  });

  it('"Praticar sem mudar a fase" só abre', async () => {
    const user = userEvent.setup();
    const { router } = await open('new');
    const length = router.history.length;
    await user.click(screen.getByRole('link', { name: 'Praticar sem mudar a fase' }));
    await inPractice();
    expect(sent()).toEqual([]);
    // Sem empilhar: o Voltar do navegador não devolve o painel de fim.
    expect(router.history.length).toBe(length);
  });

  it('falha: a escolha fica, o foco fica no botão e "Tentar de novo" reenvia os mesmos IDs', async () => {
    server.changeStudyPhase.mockRejectedValueOnce(new Error('rede fora'));
    const user = userEvent.setup();
    const { container } = await open('new');
    await user.click(radio(60));
    await user.click(submit());
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível mudar a fase');
    expect(radio(60).checked).toBe(true);
    expect(document.activeElement).toBe(submit());
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await inPractice();
    const [first, second] = sent();
    expect([second.id, second.unraveling]).toEqual([first.id, first.unraveling]);
  });

  it('enquanto grava o painel não se refaz, e um segundo toque não envia', async () => {
    let answer: (value: { status: string }) => void = () => undefined;
    server.changeStudyPhase.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    await open('unraveling');
    await user.click(radio(80));
    await user.click(submit());
    show({ phase: 'practicing' });
    expect(radio(80).checked).toBe(true);
    expect(disabled(submit())).toBe(true);
    await user.click(submit());
    expect(sent()).toHaveLength(1);
    await act(async () => answer({ status: 'recorded' }));
    await inPractice();
  });

  it('a resposta que chega depois de sair do fim não leva a lugar nenhum', async () => {
    let answer: (value: { status: string }) => void = () => undefined;
    server.changeStudyPhase.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    const { router } = await open('unraveling');
    await user.click(radio(80));
    await user.click(submit());
    show({ shown: false });
    await act(async () => answer({ status: 'recorded' }));
    expect(router.state.location.pathname).toBe('/textos/t1/desvendar');
    expect(screen.queryByText('tela do Praticar')).toBeNull();
  });

  it('a fase mudou em outra aba: avisa, mostra as ações da fase atual e o foco vai ao título', async () => {
    server.changeStudyPhase.mockImplementation(async () => {
      view = { ...view, phase: 'mastering' };
      for (const listener of listeners) listener();
      return { status: 'conflict' };
    });
    const user = userEvent.setup();
    const { container } = await open('unraveling');
    // O leitor de tela lê a descrição do título no instante do foco: ela tem de estar ligada antes, e só por esse caminho.
    const heading = screen.getByRole('heading', { level: 2 });
    const heard: (string | undefined)[] = [];
    heading.addEventListener('focus', () => heard.push(described(heading)));
    await user.click(radio(80));
    await user.click(submit());
    await screen.findByText('A fase mudou em outra aba.');
    await waitFor(() => expect(heard).toEqual(['A fase mudou em outra aba.']));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('link', { name: 'Ir para Praticar' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('4.2: fim do Desvendar nos outros casos', () => {
  it.each(['practicing', 'mastering', 'done'] as const)('em "%s" só vai ao Praticar, sem pergunta', async (phase) => {
    const user = userEvent.setup();
    const { router, container } = await open(phase);
    const length = router.history.length;
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('link', { name: 'Ir para Praticar' }));
    await inPractice();
    expect(sent()).toEqual([]);
    expect(router.history.length).toBe(length);
  });

  it.each(['new', 'practicing'] as const)(
    'sem áudio, em "%s": desligado, com o motivo e "Enviar áudio"',
    async (phase) => {
      const user = userEvent.setup();
      const { router, container } = await open(phase, { hasAudio: false });
      const go = screen.getByRole('button', { name: 'Ir para Praticar' });
      expect(disabled(go)).toBe(true);
      expect(described(go)).toBe('Para praticar, envie o áudio.');
      expect(screen.queryByRole('radio')).toBeNull();
      expect(screen.getByRole('link', { name: 'Enviar áudio' }).getAttribute('href')).toBe(
        '/textos/t1/editar?passo=3&variante=v2',
      );
      expect(await axeViolations(container)).toEqual([]);
      await user.click(go);
      expect(router.state.location.pathname).toBe('/textos/t1/desvendar');
    },
  );
});
