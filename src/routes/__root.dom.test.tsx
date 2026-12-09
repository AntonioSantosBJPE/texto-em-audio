import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RootDocument } from '@/routes/__root';
import { SYSTEM_THEME_SCRIPT, type Theme } from '@/shared/lib/theme';

function ssr(theme: Theme) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return renderToString(
    <RouterContextProvider router={router}>
      <RootDocument theme={theme}>
        <p>conteúdo</p>
      </RootDocument>
    </RouterContextProvider>,
  );
}

it('dark: html com class="dark" e sem script de tema', () => {
  const html = ssr('dark');
  expect(html).toContain('<html lang="pt-BR" class="dark">');
  expect(html).not.toContain(SYSTEM_THEME_SCRIPT);
});

it('light: html sem classe e sem script de tema', () => {
  const html = ssr('light');
  expect(html).toContain('<html lang="pt-BR">');
  expect(html).not.toContain('class="dark"');
  expect(html).not.toContain(SYSTEM_THEME_SCRIPT);
});

it('system: html sem classe e com o script estático', () => {
  const html = ssr('system');
  expect(html).toContain('<html lang="pt-BR">');
  expect(html).toContain(`<script>${SYSTEM_THEME_SCRIPT}</script>`);
});
