import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

const { useCanonicalSearch } = await import('./use-canonical-search');

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

type Search = Record<string, string | number | undefined>;

const mount = (search: Search, canonical: Search) =>
  renderHook((props) => useCanonicalSearch({ to: '/textos/$textId/desvendar', textId: 't', ...props }), {
    initialProps: { search, canonical },
  });

it('a URL igual ao que a tela mostra não navega, nem a cada desenho', () => {
  const { rerender } = mount({ variante: undefined, frase: 2 }, { variante: undefined, frase: 2 });
  rerender({ search: { variante: undefined, frase: 2 }, canonical: { variante: undefined, frase: 2 } });
  expect(navigate).not.toHaveBeenCalled();
});

it('uma chave diferente troca a entrada pelo que a tela mostra', () => {
  mount({ variante: 'sumiu', frase: 9 }, { variante: undefined, frase: 2 });
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith({
    to: '/textos/$textId/desvendar',
    params: { textId: 't' },
    search: { variante: undefined, frase: 2 },
    replace: true,
    resetScroll: false,
    state: true,
  });
});

it('outro valor estranho, com o mesmo certo, navega de novo', () => {
  const canonical = { frase: 1 };
  const { rerender } = mount({ frase: 8 }, canonical);
  rerender({ search: { frase: 9 }, canonical });
  expect(navigate).toHaveBeenCalledTimes(2);
});
