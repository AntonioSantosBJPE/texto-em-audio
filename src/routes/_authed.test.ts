import { isRedirect } from '@tanstack/react-router';
import { beforeEach, expect, it, vi } from 'vitest';

const getCookie = vi.fn<(name: string) => string | undefined>();
vi.mock('@tanstack/react-start/server', () => ({ getCookie }));
const getSessionUser = vi.fn<() => Promise<{ id: string; email: string; name: string } | null>>();
vi.mock('@/features/auth/session.server', () => ({ getSessionUser }));

const USER = { id: 'u1', email: 'eu@exemplo.com', name: 'Eu' };

beforeEach(() => {
  getCookie.mockReset();
  getSessionUser.mockReset();
  getSessionUser.mockResolvedValue(USER);
});

type Location = { pathname: string; searchStr: string };
async function runBeforeLoad(location: Location = { pathname: '/', searchStr: '' }) {
  const { Route } = await import('@/routes/_authed');
  const beforeLoad = Route.options.beforeLoad as unknown as (ctx: {
    location: Location;
    context: object;
    matches: object[];
  }) => Promise<{
    user: typeof USER;
    sidebarCollapsed: boolean;
  }>;
  return beforeLoad({ location, context: { checked: { user: null } }, matches: [] });
}

async function sidebarCollapsedFor(cookie: string | undefined) {
  getCookie.mockImplementation((name) => (name === 'sidebar' ? cookie : undefined));
  return (await runBeforeLoad()).sidebarCollapsed;
}

it('SSR: cookie sidebar=collapsed chega ao contexto como recolhido', async () => {
  expect(await sidebarCollapsedFor('collapsed')).toBe(true);
});

it('SSR: expanded, ausente ou inválido chegam como aberto', async () => {
  expect(await sidebarCollapsedFor('expanded')).toBe(false);
  expect(await sidebarCollapsedFor(undefined)).toBe(false);
  expect(await sidebarCollapsedFor('roxo')).toBe(false);
});

it('com sessão, o usuário vai para o contexto', async () => {
  expect((await runBeforeLoad()).user).toEqual(USER);
});

it('sem sessão, redireciona ao login levando o caminho e a busca de origem', async () => {
  getSessionUser.mockResolvedValue(null);
  const thrown = await runBeforeLoad({ pathname: '/textos', searchStr: '?fase=novo' }).catch((error: unknown) => error);
  expect(isRedirect(thrown)).toBe(true);
  expect((thrown as { options: unknown }).options).toMatchObject({
    to: '/login',
    search: { redirect: '/textos?fase=novo' },
  });
});
