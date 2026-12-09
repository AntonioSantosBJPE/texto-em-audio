import { beforeEach, expect, it, vi } from 'vitest';

const getCookie = vi.fn<(name: string) => string | undefined>();
vi.mock('@tanstack/react-start/server', () => ({ getCookie }));

beforeEach(() => getCookie.mockReset());

async function sidebarCollapsedFor(cookie: string | undefined) {
  getCookie.mockImplementation((name) => (name === 'sidebar' ? cookie : undefined));
  const { Route } = await import('@/routes/_authed');
  const beforeLoad = Route.options.beforeLoad as unknown as () => { sidebarCollapsed: boolean };
  return beforeLoad().sidebarCollapsed;
}

it('SSR: cookie sidebar=collapsed chega ao contexto como recolhido', async () => {
  expect(await sidebarCollapsedFor('collapsed')).toBe(true);
});

it('SSR: expanded, ausente ou inválido chegam como aberto', async () => {
  expect(await sidebarCollapsedFor('expanded')).toBe(false);
  expect(await sidebarCollapsedFor(undefined)).toBe(false);
  expect(await sidebarCollapsedFor('roxo')).toBe(false);
});
