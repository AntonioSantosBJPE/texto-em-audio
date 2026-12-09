import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Route } from '@/routes/index';

afterEach(cleanup);

it('mostra o título da página inicial', () => {
  const Home = Route.options.component;
  if (!Home) throw new Error('A rota / não define componente');
  render(<Home />);
  expect(screen.getByRole('heading', { level: 1, name: 'Texto em Áudio' })).toBeTruthy();
});
