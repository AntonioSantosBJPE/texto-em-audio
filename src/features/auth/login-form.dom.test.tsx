import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';

type SignInResult = { error: { status: number } | null };
const signInEmail = vi.fn<(input: { email: string; password: string }) => Promise<SignInResult>>();
vi.mock('./auth-client', () => ({ authClient: { signIn: { email: signInEmail } } }));

const { LoginForm } = await import('./login-form');

const onSuccess = vi.fn<(to: string) => void>();

beforeEach(() => {
  signInEmail.mockReset();
  onSuccess.mockReset();
});
afterEach(cleanup);

async function submit(email: string, password: string, redirect?: string) {
  const user = userEvent.setup();
  render(<LoginForm redirect={redirect} onSuccess={onSuccess} />);
  if (email) await user.type(screen.getByLabelText('E-mail'), email);
  if (password) await user.type(screen.getByLabelText('Senha'), password);
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
  return user;
}

it('login certo envia as credenciais e segue para o redirect interno', async () => {
  signInEmail.mockResolvedValue({ error: null });
  await submit('eu@exemplo.com', 'uma frase longa', '/textos?fase=novo');
  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('/textos?fase=novo'));
  expect(signInEmail).toHaveBeenCalledWith({ email: 'eu@exemplo.com', password: 'uma frase longa' });
});

it.each(['//evil.com', 'https://evil.com', '/\\evil.com', undefined])(
  'ignora o redirect %s e vai para a raiz',
  async (target) => {
    signInEmail.mockResolvedValue({ error: null });
    await submit('eu@exemplo.com', 'uma frase longa', target);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('/'));
  },
);

it('login errado mostra o erro genérico, marca só a senha e não navega', async () => {
  signInEmail.mockResolvedValue({ error: { status: 401 } });
  await submit('eu@exemplo.com', 'errada');
  expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.');
  expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBeNull();
  expect(onSuccess).not.toHaveBeenCalled();
});

it('429 mostra a mensagem de muitas tentativas', async () => {
  signInEmail.mockResolvedValue({ error: { status: 429 } });
  await submit('eu@exemplo.com', 'errada');
  expect((await screen.findByRole('alert')).textContent).toBe('Muitas tentativas. Tente de novo em alguns minutos.');
  expect(onSuccess).not.toHaveBeenCalled();
});

it('falha de rede cai no erro genérico', async () => {
  signInEmail.mockRejectedValue(new Error('rede'));
  await submit('eu@exemplo.com', 'errada');
  expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.');
});

it('campos vazios ou e-mail inválido não chegam ao servidor', async () => {
  await submit('', '');
  expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.');
  cleanup();
  await submit('isto-nao-e-email', 'x');
  expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.');
  expect(signInEmail).not.toHaveBeenCalled();
});

it('o olho alterna a visibilidade da senha', async () => {
  const user = userEvent.setup();
  render(<LoginForm onSuccess={onSuccess} />);
  const password = screen.getByLabelText('Senha');
  expect(password.getAttribute('type')).toBe('password');
  await user.click(screen.getByRole('button', { name: 'Mostrar senha' }));
  expect(password.getAttribute('type')).toBe('text');
  await user.click(screen.getByRole('button', { name: 'Ocultar senha' }));
  expect(password.getAttribute('type')).toBe('password');
});

it('não tem violações de acessibilidade, nem com o erro à mostra', async () => {
  signInEmail.mockResolvedValue({ error: { status: 401 } });
  const { container } = render(<LoginForm onSuccess={onSuccess} />);
  expect(await axeViolations(container)).toEqual([]);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('E-mail'), 'eu@exemplo.com');
  await user.type(screen.getByLabelText('Senha'), 'errada');
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('alert');
  expect(await axeViolations(container)).toEqual([]);
});
