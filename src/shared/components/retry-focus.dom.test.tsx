import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaleNotice } from '@/features/today/stale-notice';
import { LoadFailure, RouteError } from '@/shared/components/load-failure';
import { NoticeRegion, useNotice } from '@/shared/components/notice-region';
import { deferred } from '@/shared/lib/test/deferred';

afterEach(cleanup);

const retry = () => screen.findByRole('button', { name: 'Tentar de novo' });
const main = () => screen.getByRole('main');
const active = () => document.activeElement;
const macrotask = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

// A tela de erro de rota de verdade: tentar de novo a desmonta até o loader responder.
async function failedRoute() {
  const attempts: ReturnType<typeof deferred<void>>[] = [];
  const load = vi.fn(() => {
    const attempt = deferred<void>();
    attempts.push(attempt);
    return attempt.promise;
  });
  const root = createRootRoute({
    component: () => (
      <>
        <a href="/fora">Fora</a>
        <main>
          <Outlet />
        </main>
      </>
    ),
  });
  const route = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: load,
    component: () => <h1>Carregou</h1>,
    pendingComponent: () => <p>Carregando</p>,
    errorComponent: RouteError,
    pendingMs: 0,
    pendingMinMs: 0,
  });
  const router = createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory() });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(attempts).toHaveLength(1));
  await act(async () => attempts[0]?.reject(new Error('rede')));
  const button = await retry();
  const settle = async (index: number, ok: boolean) => {
    await waitFor(() => expect(attempts.length).toBeGreaterThan(index));
    await act(async () => (ok ? attempts[index]?.resolve() : attempts[index]?.reject(new Error('rede'))));
    await macrotask();
  };
  return { load, button, settle };
}

describe('2.1f: "Tentar de novo" na falha da tela (LoadFailure)', () => {
  it('a falha inicial não rouba o foco', async () => {
    await failedRoute();
    expect(active()).toBe(document.body);
  });

  it('falhando de novo o foco fica no botão; dando certo vai para a região da tela', async () => {
    const { button, settle } = await failedRoute();
    button.focus();
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    await settle(1, false);
    const again = await retry();
    await waitFor(() => expect(active()).toBe(again));
    await userEvent.keyboard('{Enter}');
    await settle(2, true);
    await screen.findByText('Carregou');
    await waitFor(() => expect(active()).toBe(main()));
  });

  it('acionado sem o foco no botão, não leva o foco a lugar nenhum', async () => {
    const { button, settle } = await failedRoute();
    fireEvent.click(button);
    await settle(1, true);
    await screen.findByText('Carregou');
    expect(active()).toBe(document.body);
  });

  it('vários acionamentos fazem uma tentativa só', async () => {
    const { button, load } = await failedRoute();
    button.focus();
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    await macrotask();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('voltar do navegador durante a tentativa conta como saída', async () => {
    const { button, settle } = await failedRoute();
    button.focus();
    await userEvent.keyboard('{Enter}');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    await settle(1, true);
    await screen.findByText('Carregou');
    expect(active()).toBe(document.body);
  });

  it('quem foi a outro lugar durante a tentativa não é puxado de volta', async () => {
    const { button, settle } = await failedRoute();
    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    const elsewhere = screen.getByRole('link', { name: 'Fora' });
    elsewhere.focus();
    elsewhere.blur();
    await settle(1, true);
    await screen.findByText('Carregou');
    expect(active()).toBe(document.body);
  });
});

const attempts: ReturnType<typeof deferred<boolean>>[] = [];

function Banner({ kind }: { kind: 'stale' | 'failure' }) {
  const [shown, setShown] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const onRetry = async () => {
    const attempt = deferred<boolean>();
    attempts.push(attempt);
    setRetrying(true);
    const ok = await attempt.promise;
    setRetrying(false);
    setShown(!ok);
  };
  return (
    <main>
      {shown && kind === 'stale' && <StaleNotice retrying={retrying} onRetry={onRetry} />}
      {shown && kind === 'failure' && <LoadFailure heading="x" onRetry={onRetry} />}
    </main>
  );
}

describe('2.1f: aviso que fica na tela durante a tentativa', () => {
  it.each(['stale', 'failure'] as const)(
    '%s: uma tentativa só, o foco fica e, dando certo, vai à região',
    async (kind) => {
      attempts.length = 0;
      render(<Banner kind={kind} />);
      expect(active()).toBe(document.body);
      const button = (await retry()) as HTMLButtonElement;
      button.focus();
      await userEvent.keyboard('{Enter}{Enter}{Enter}');
      expect(attempts).toHaveLength(1);
      // `disabled` tiraria o foco no navegador.
      expect(button.disabled).toBe(false);
      if (kind === 'stale') expect(button.getAttribute('aria-disabled')).toBe('true');
      await act(async () => attempts[0]?.resolve(false));
      await macrotask();
      expect(active()).toBe(button);
      await userEvent.keyboard('{Enter}');
      await act(async () => attempts[1]?.resolve(true));
      await waitFor(() => expect(active()).toBe(main()));
    },
  );

  it('quem saiu do botão não é puxado de volta', async () => {
    attempts.length = 0;
    render(<Banner kind="stale" />);
    const button = await retry();
    button.focus();
    await userEvent.keyboard('{Enter}');
    button.blur();
    await macrotask();
    await act(async () => attempts[0]?.resolve(true));
    await macrotask();
    expect(active()).toBe(document.body);
  });
});

const noticeAttempts: ReturnType<typeof deferred<boolean>>[] = [];

function Screen() {
  const { notice, show } = useNotice();
  const run = async () => {
    const attempt = deferred<boolean>();
    noticeAttempts.push(attempt);
    if (await attempt.promise) show({ kind: 'ok', message: 'Feito' });
    else show({ kind: 'bad', message: 'Falhou', retry: run });
  };
  return (
    <main>
      <button type="button" onClick={() => void run()}>
        Agir
      </button>
      <NoticeRegion notice={notice} />
    </main>
  );
}

it('2.1f: botão escondido (o `Suspense` do roteador) conta como fora da tela', async () => {
  render(
    <main>
      <StaleNotice
        retrying={false}
        onRetry={() => {
          const button = screen.getByRole('button');
          button.checkVisibility = () => false;
          fireEvent.focusOut(button);
        }}
      />
    </main>,
  );
  (await retry()).focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(active()).toBe(main()));
});

let succeed = () => {};
function TwoNotices() {
  const first = useNotice();
  const other = useNotice();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    other.show({ kind: 'bad', message: 'Outra falhou', retry: () => {} });
    first.show({
      kind: 'bad',
      message: 'Falhou',
      retry: () =>
        new Promise<void>((resolve) => {
          succeed = () => {
            first.show({ kind: 'ok', message: 'Feito' });
            resolve();
          };
        }),
    });
  }, [first.show, other.show]);
  return (
    <main>
      <NoticeRegion notice={first.notice} />
      <NoticeRegion notice={other.notice} />
    </main>
  );
}

describe('2.1f: aviso de ação que falhou (NoticeRegion)', () => {
  it('falhando de novo o foco fica no botão; dando certo vai à região', async () => {
    noticeAttempts.length = 0;
    render(<Screen />);
    await userEvent.click(screen.getByRole('button', { name: 'Agir' }));
    await act(async () => noticeAttempts[0]?.resolve(false));
    (await retry()).focus();
    await userEvent.keyboard('{Enter}{Enter}');
    expect(noticeAttempts).toHaveLength(2);
    await act(async () => noticeAttempts[1]?.resolve(false));
    await macrotask();
    expect(active()).toBe(await retry());
    await userEvent.keyboard('{Enter}');
    await act(async () => noticeAttempts[2]?.resolve(true));
    await waitFor(() => expect(active()).toBe(main()));
  });

  it('o sucesso de uma ação não leva o foco ao "Tentar de novo" do aviso de outra', async () => {
    render(<TwoNotices />);
    const [mine] = await screen.findAllByRole('button', { name: 'Tentar de novo' });
    mine?.focus();
    await userEvent.keyboard('{Enter}');
    await act(async () => succeed());
    await waitFor(() => expect(active()).toBe(main()));
  });
});
