import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Rota `ssr: false` com o `pendingComponent` em pedaço à parte: o servidor suspende no primeiro render de cada processo e o
// script do React pode lançar no navegador (react/react#35056).
const ROUTES = 'src/routes';
const files = readdirSync(ROUTES, { recursive: true, encoding: 'utf8' }).filter(
  (file) =>
    file.endsWith('.tsx') &&
    !file.includes('.test.') &&
    /\bssr: false\b/.test(readFileSync(join(ROUTES, file), 'utf8')),
);

describe('rotas renderizadas só no navegador', () => {
  it('a busca acha as telas de cards', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        '_authed/cards.index.tsx',
        '_authed/cards.revisar.tsx',
        '_authed/cards.estudo-livre.tsx',
      ]),
    );
  });

  it.each(files)('%s não separa o `pendingComponent` do resto da rota', async (file) => {
    const { Route } = await import(/* @vite-ignore */ `./${file.replace(/\.tsx$/, '')}.tsx`);
    expect(Route.options.codeSplitGroupings?.flat() ?? []).not.toContain('pendingComponent');
  });
});
