import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaveGuard } from './leave-guard';
import type { UploadGuard } from './use-audio-uploads';

// O texto aberto e uma outra tela, num roteador de teste; o aviso lê as refs de agora, como na tela de verdade.
async function open(state: { dirty: boolean; busy: boolean }) {
  const dirty = { current: state.dirty };
  const cancelAll = vi.fn();
  const uploads: { current: UploadGuard } = { current: { busy: state.busy, cancelAll } };
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/textos/$textId/editar',
        component: () => (
          <>
            <LeaveGuard dirty={dirty} uploads={uploads} textId="abc" />
            <Link to="/textos">Sair</Link>
          </>
        ),
      }),
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/textos/abc/editar'] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  await screen.findByText('Sair');
  return { router, dirty, uploads, cancelAll };
}

afterEach(cleanup);

describe('C-11: sair do texto', () => {
  it('sem mudanças e sem envio, sai sem perguntar', async () => {
    const { router } = await open({ dirty: false, busy: false });
    await userEvent.setup().click(screen.getByText('Sair'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('só mudanças: o aviso de sempre', async () => {
    const { router } = await open({ dirty: true, busy: false });
    await userEvent.setup().click(screen.getByText('Sair'));
    expect((await screen.findByRole('alertdialog')).textContent).toContain('Sair sem salvar?');
    expect(router.state.location.pathname).toBe('/textos/abc/editar');
  });

  it('só envio: pergunta "Cancelar o envio?"; continuar mantém tudo e cancelar e sair interrompe o envio', async () => {
    const u = userEvent.setup();
    const { router, cancelAll } = await open({ dirty: false, busy: true });
    await u.click(screen.getByText('Sair'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Cancelar o envio?');
    expect(dialog.textContent).toContain('O áudio ainda está sendo enviado. Se sair agora, o envio é cancelado.');
    await u.click(screen.getByRole('button', { name: 'Continuar enviando' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(cancelAll).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/textos/abc/editar');

    await u.click(screen.getByText('Sair'));
    await u.click(await screen.findByRole('button', { name: 'Cancelar e sair' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(cancelAll).toHaveBeenCalledTimes(1);
  });

  it('envio e mudanças juntos: uma pergunta só, que diz as duas coisas', async () => {
    const { router, cancelAll } = await open({ dirty: true, busy: true });
    await userEvent.setup().click(screen.getByText('Sair'));
    const dialog = await screen.findAllByRole('alertdialog');
    expect(dialog).toHaveLength(1);
    expect(dialog[0]?.textContent).toContain('Cancelar o envio?');
    expect(dialog[0]?.textContent).toContain('há mudanças não salvas');
    expect(dialog[0]?.textContent).toContain('as mudanças deste texto são perdidas');
    expect(router.state.location.pathname).toBe('/textos/abc/editar');
    expect(cancelAll).not.toHaveBeenCalled();
  });
});
