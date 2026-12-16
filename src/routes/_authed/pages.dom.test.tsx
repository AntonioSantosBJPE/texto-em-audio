import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Route as Hoje } from '@/routes/_authed/index';

afterEach(cleanup);

it.each([['Hoje', Hoje]])('página provisória %s mostra só o título', (title, route) => {
  const Page = route.options.component;
  if (!Page) throw new Error(`A rota ${title} não define componente`);
  render(<Page />);
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
});
