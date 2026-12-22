// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetUser, readConfirmedUser, rememberUser } from '@/shared/lib/confirmed-user';

type User = { id: string; email: string; name: string } | null;
const getSessionUser = vi.fn<() => Promise<User>>();
vi.mock('./session.server', () => ({ getSessionUser }));
const { configureSessionCheck, confirmSession } = await import('./session-check');

const USER = { id: 'u1', email: 'eu@exemplo.com', name: 'Eu' };
let href = '/textos?fase=novo';
const goToLogin = vi.fn<(redirect: string) => Promise<void>>(async () => {});
const reload = vi.fn();
const onExpired = vi.fn();

beforeEach(() => {
  href = '/textos?fase=novo';
  getSessionUser.mockReset();
  goToLogin.mockClear();
  reload.mockClear();
  onExpired.mockClear();
  forgetUser();
  rememberUser(USER);
  configureSessionCheck({ currentHref: () => href, goToLogin, reload, onExpired });
});

describe('C-14: conferência da sessão', () => {
  it('sessão vencida: para o que é da conta, esquece o usuário e leva ao login com a tela da hora da resposta', async () => {
    let answer: (user: User) => void = () => {};
    getSessionUser.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const checking = confirmSession();
    href = '/ajustes';
    answer(null);
    await checking;
    expect(goToLogin).toHaveBeenCalledWith('/ajustes');
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(readConfirmedUser()).toBeNull();
  });

  it('já no login, não faz nada', async () => {
    href = '/login?redirect=%2Ftextos';
    getSessionUser.mockResolvedValue(null);
    await confirmSession();
    expect(goToLogin).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('pedidos durante a conferência dividem a mesma, que só termina depois da ida ao login', async () => {
    getSessionUser.mockResolvedValue(null);
    let arrive = () => {};
    goToLogin.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        arrive = resolve;
      }),
    );
    let done = false;
    const first = confirmSession();
    const second = confirmSession().then(() => {
      done = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getSessionUser).toHaveBeenCalledTimes(1);
    expect(done).toBe(false);
    arrive();
    await Promise.all([first, second]);
    expect(done).toBe(true);
  });

  it('outra conta: recarrega', async () => {
    getSessionUser.mockResolvedValue({ ...USER, id: 'u2' });
    await confirmSession();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(goToLogin).not.toHaveBeenCalled();
  });

  it('mesma conta: guarda o nome novo', async () => {
    getSessionUser.mockResolvedValue({ ...USER, name: 'Outro nome' });
    await confirmSession();
    expect(readConfirmedUser()?.name).toBe('Outro nome');
    expect(reload).not.toHaveBeenCalled();
  });

  it('falha na conferência não mexe em nada', async () => {
    getSessionUser.mockRejectedValue(new Error('sem rede'));
    await confirmSession();
    expect(goToLogin).not.toHaveBeenCalled();
    expect(readConfirmedUser()).toEqual(USER);
  });
});
