import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

const signOut = vi.fn<() => Promise<unknown>>();
vi.mock('@/features/auth/auth-client', () => ({ authClient: { signOut } }));

const { Route } = await import('@/routes/_authed/ajustes');

const assign = vi.fn<(url: string) => void>();
vi.stubGlobal('location', { ...window.location, assign });

afterEach(() => {
  cleanup();
  signOut.mockReset();
  assign.mockReset();
});

it('Sair encerra a sessão e só depois volta ao login', async () => {
  const order: string[] = [];
  signOut.mockImplementation(async () => {
    order.push('signOut');
  });
  assign.mockImplementation((url) => {
    order.push(`assign ${url}`);
  });
  const Page = Route.options.component;
  if (!Page) throw new Error('A rota Ajustes não define componente');
  render(<Page />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Sair' }));
  await waitFor(() => expect(assign).toHaveBeenCalled());
  expect(order).toEqual(['signOut', 'assign /login']);
});
