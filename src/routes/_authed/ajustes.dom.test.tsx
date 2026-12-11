import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

// Bordas: o cliente de auth (rede) e a navegação. A tela de Ajustes é trocada por um botão que só chama `onSignOut`,
// porque o que a rota decide é a ordem: encerrar a sessão e só depois ir ao login.
const signOut = vi.fn<() => Promise<unknown>>();
const playerSignOut = vi.fn();
vi.mock('@/shared/audio/player', () => ({ getPlayer: () => ({ signOut: playerSignOut }) }));
vi.mock('@/features/auth/auth-client', () => ({ authClient: { signOut } }));
vi.mock('@/features/settings/settings-page', () => ({
  SettingsPage: ({ onSignOut }: { onSignOut: () => Promise<void> }) => (
    <button type="button" onClick={() => void onSignOut()}>
      Sair
    </button>
  ),
}));

const { Route } = await import('@/routes/_authed/ajustes');

const assign = vi.fn<(url: string) => void>();
vi.stubGlobal('location', { ...window.location, assign });
vi.spyOn(Route, 'useRouteContext').mockReturnValue({ user: { email: 'eu@exemplo.com' }, theme: 'system' } as never);

afterEach(() => {
  cleanup();
  signOut.mockReset();
  assign.mockReset();
  playerSignOut.mockReset();
});

it('Sair encerra a sessão e só depois volta ao login', async () => {
  const order: string[] = [];
  let finishSignOut: () => void = () => {};
  signOut.mockImplementation(
    () =>
      new Promise<{ error: null }>((resolve) => {
        order.push('signOut');
        finishSignOut = () => resolve({ error: null });
      }),
  );
  assign.mockImplementation((url) => {
    order.push(`assign ${url}`);
  });
  const Page = Route.options.component;
  if (!Page) throw new Error('A rota Ajustes não define componente');
  render(<Page />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Sair' }));
  await waitFor(() => expect(signOut).toHaveBeenCalled());
  expect(assign).not.toHaveBeenCalled(); // o login só depois de a sessão terminar
  finishSignOut();
  await waitFor(() => expect(assign).toHaveBeenCalled());
  expect(order).toEqual(['signOut', 'assign /login']);
});

async function clickSignOut() {
  const Page = Route.options.component;
  if (!Page) throw new Error('A rota Ajustes não define componente');
  render(<Page />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Sair' }));
  await waitFor(() => expect(assign).toHaveBeenCalled());
}

it('Sair que valeu fecha o player e apaga o guardado', async () => {
  signOut.mockResolvedValue({ data: { success: true }, error: null });
  await clickSignOut();
  expect(playerSignOut).toHaveBeenCalledTimes(1);
});

it('Sair que o servidor recusou (erro devolvido, não lançado) não fecha o player', async () => {
  signOut.mockResolvedValue({ data: null, error: { status: 500, message: 'falhou' } });
  await clickSignOut();
  expect(playerSignOut).not.toHaveBeenCalled();
});
