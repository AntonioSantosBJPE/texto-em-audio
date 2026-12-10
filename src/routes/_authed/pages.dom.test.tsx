import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Route as Hoje } from '@/routes/_authed/index';
import { Route as Ouvir } from '@/routes/_authed/ouvir';
import { Route as Textos } from '@/routes/_authed/textos.index';

afterEach(cleanup);

it.each([
  ['Hoje', Hoje],
  ['Ouvir', Ouvir],
])('página provisória %s mostra só o título', (title, route) => {
  const Page = route.options.component;
  if (!Page) throw new Error(`A rota ${title} não define componente`);
  render(<Page />);
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
});

it('Textos mostra o título e o link "Novo texto" para o cadastro', async () => {
  const Page = Textos.options.component;
  if (!Page) throw new Error('A rota Textos não define componente');
  const root = createRootRoute({ component: Page });
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/textos/novo' })]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Textos' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Novo texto' }).getAttribute('href')).toBe('/textos/novo');
});
