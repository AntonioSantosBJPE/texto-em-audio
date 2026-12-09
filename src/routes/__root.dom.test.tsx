import { existsSync, readFileSync } from 'node:fs';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { RootDocument, Route } from '@/routes/__root';
import { SYSTEM_THEME_SCRIPT, setTheme, type Theme } from '@/shared/lib/theme';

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

it('o head aponta para um favicon que existe em public/', () => {
  const head = (Route.options.head as () => { links: { rel: string; href: string }[] })();
  const icon = head.links.find((link) => link.rel === 'icon');
  expect(icon?.href).toBe('/favicon.svg');
  expect(existsSync(`public${icon?.href}`)).toBe(true);
  expect(readFileSync(`public${icon?.href}`, 'utf8')).toContain('#D2562A');
});

// A troca de tema é feita direto no DOM por `setTheme`; a navegação seguinte entrega ao root o tema novo do cookie.
// O root não pode reaplicar a classe e desfazer a troca.
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.className = '';
});

function mountRoot(theme: Theme) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const tree = (current: Theme) => (
    <RouterContextProvider router={router}>
      <RootDocument theme={current}>
        <p>conteúdo</p>
      </RootDocument>
    </RouterContextProvider>
  );
  const root = createRoot(document);
  act(() => root.render(tree(theme)));
  return { rerender: (next: Theme) => act(() => root.render(tree(next))), unmount: () => act(() => root.unmount()) };
}

it('escuro → sistema num aparelho escuro: a navegação seguinte não tira a classe', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('dark') }));
  document.documentElement.classList.add('dark');
  const page = mountRoot('dark');
  setTheme('system');
  page.rerender('system');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  page.unmount();
});

it('sistema → escuro → claro: cada troca vale depois de o root receber o tema novo', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '' }));
  const page = mountRoot('system');
  setTheme('dark');
  page.rerender('dark');
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  setTheme('light');
  page.rerender('light');
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  page.rerender('light');
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  page.unmount();
});
