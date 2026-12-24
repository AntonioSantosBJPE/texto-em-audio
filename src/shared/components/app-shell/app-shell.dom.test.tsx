import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle } from '@/shared/audio/player-test-kit';
import { AppShell } from '@/shared/components/app-shell/app-shell';
import { readSidebarCookie } from '@/shared/lib/sidebar';
import { axeViolations } from '@/shared/lib/test/axe';

function makeRouter(initialCollapsed: boolean, path = '/textos') {
  const root = createRootRoute({
    component: () => (
      <AppShell initialCollapsed={initialCollapsed}>
        <Outlet />
      </AppShell>
    ),
  });
  const page = (to: string, title: string) =>
    createRoute({ getParentRoute: () => root, path: to, component: () => <h1>{title}</h1> });
  return createRouter({
    routeTree: root.addChildren([
      page('/', 'Hoje'),
      page('/textos', 'Textos'),
      page('/ouvir', 'Ouvir'),
      page('/progresso', 'Progresso'),
      page('/ajustes', 'Ajustes'),
      page('/textos/arquivados', 'Arquivados'),
      page('/textos/novo', 'Novo texto'),
      page('/textos/$textId/editar', 'Editar texto'),
      createRoute({
        getParentRoute: () => root,
        path: '/foco',
        staticData: { focusMode: true },
        component: () => <h1>Tela de foco</h1>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

async function renderShell(initialCollapsed = false, path = '/textos') {
  const router = makeRouter(initialCollapsed, path);
  await router.load();
  return render(<RouterProvider router={router} />);
}

const sidebar = () => screen.getByRole('navigation', { name: 'Menu lateral' });
const bottom = () => screen.getByRole('navigation', { name: 'Barra inferior' });
const ITEMS = ['Hoje', 'Textos', 'Cards', 'Palavras', 'Ouvir', 'Progresso', 'Ajustes'];
// No celular o Progresso e os Ajustes abrem pelo topo da Hoje.
const PHONE_ITEMS = ITEMS.slice(0, -2);

beforeEach(() => {
  document.documentElement.className = '';
  // biome-ignore lint/suspicious/noDocumentCookie: limpa o cookie entre testes
  document.cookie = 'sidebar=; path=/; max-age=0';
});
afterEach(() => {
  cleanup();
  resetPlayer();
});

it('menu lateral tem os seis itens e marca o atual com aria-current', async () => {
  await renderShell(false, '/ouvir');
  const links = within(sidebar()).getAllByRole('link');
  expect(links.map((l) => l.textContent)).toEqual(ITEMS);
  expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Ouvir']);
});

it('"Hoje" só fica marcado em /, não nas outras rotas', async () => {
  await renderShell(false, '/');
  const current = within(sidebar())
    .getAllByRole('link')
    .filter((l) => l.getAttribute('aria-current') === 'page');
  expect(current.map((l) => l.textContent)).toEqual(['Hoje']);
});

it('o botão de recolher tem rótulo, grava o cookie e recolhe sem recarregar', async () => {
  const user = userEvent.setup();
  await renderShell(false);
  const toggle = within(sidebar()).getByRole('button', { name: 'Recolher menu' });
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  await user.click(toggle);
  expect(readSidebarCookie(document.cookie)).toBe('collapsed');
  expect(sidebar().getAttribute('data-collapsed')).toBe('true');
  expect(within(sidebar()).getByRole('button', { name: 'Expandir menu' }).getAttribute('aria-expanded')).toBe('false');
  await user.click(within(sidebar()).getByRole('button', { name: 'Expandir menu' }));
  expect(readSidebarCookie(document.cookie)).toBe('expanded');
  expect(sidebar().getAttribute('data-collapsed')).toBe('false');
});

it('recolhido: só ícones (nome acessível mantido) e dica no foco por teclado', async () => {
  const user = userEvent.setup();
  await renderShell(true);
  const links = within(sidebar()).getAllByRole('link');
  expect(links.map((l) => l.textContent)).toEqual(ITEMS);
  for (const link of links) expect(link.querySelector('.sr-only')).not.toBeNull();
  await user.tab();
  await user.tab();
  expect(document.activeElement).toBe(within(sidebar()).getByRole('link', { name: 'Hoje' }));
  expect(await screen.findByText('Hoje', { selector: '[data-slot=tooltip-content]' })).toBeTruthy();
});

it('SSR: initialCollapsed vem no HTML do servidor', async () => {
  const router = makeRouter(true);
  await router.load();
  const html = renderToString(<RouterProvider router={router} />);
  expect(html).toContain('data-collapsed="true"');
  expect(html).toContain('desk:grid-cols-[68px_1fr]');
  const open = makeRouter(false);
  await open.load();
  expect(renderToString(<RouterProvider router={open} />)).toContain('data-collapsed="false"');
});

it('celular: barra inferior sem os Ajustes; menu lateral escondido por classe; só a barra aparece no celular', async () => {
  await renderShell(false, '/ouvir');
  const links = within(bottom()).getAllByRole('link');
  expect(links.map((l) => l.textContent)).toEqual(PHONE_ITEMS);
  expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Ouvir']);
  // O happy-dom não aplica CSS: confere as classes responsivas (conferidas no Chrome em 390 e 1280 px).
  // A barra e o mini-player formam uma pilha fixa; quem some no computador é a pilha.
  expect(bottom().parentElement?.className.split(/\s+/)).toContain('desk:hidden');
  expect(sidebar().className.split(/\s+/)).toEqual(expect.arrayContaining(['hidden', 'desk:flex']));
});

it.each(['/textos/novo', '/textos/abc/editar'])(
  'o cadastro (%s) esconde a barra inferior; as outras telas mostram',
  async (path) => {
    await renderShell(false, path);
    expect(screen.queryByRole('navigation', { name: 'Barra inferior' })).toBeNull();
    expect(sidebar()).toBeTruthy();
    cleanup();
    await renderShell(false, '/textos');
    expect(bottom()).toBeTruthy();
  },
);

for (const theme of ['claro', 'escuro']) {
  for (const collapsed of [false, true]) {
    it(`axe sem violações: tema ${theme}, menu ${collapsed ? 'recolhido' : 'aberto'}`, async () => {
      document.documentElement.classList.toggle('dark', theme === 'escuro');
      const { container } = await renderShell(collapsed);
      expect(await axeViolations(container)).toEqual([]);
    });
  }
}

it('o foco do botão de recolher segue o teclado depois de recolher', async () => {
  const user = userEvent.setup();
  await renderShell(false);
  await user.tab();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(sidebar().getAttribute('data-collapsed')).toBe('true'));
  expect(document.activeElement).toBe(within(sidebar()).getByRole('button', { name: 'Expandir menu' }));
  await act(async () => {});
});

it('em /textos/arquivados o item "Textos" continua marcado e a barra de baixo aparece', async () => {
  await renderShell(false, '/textos/arquivados');
  const current = within(sidebar())
    .getAllByRole('link')
    .filter((l) => l.getAttribute('aria-current') === 'page');
  expect(current.map((l) => l.textContent)).toEqual(['Textos']);
  expect(within(bottom()).getAllByRole('link')).toHaveLength(PHONE_ITEMS.length);
});

describe('modo foco: a rota pede e a casca esconde a navegação', () => {
  async function withAudio(path: string) {
    const rig = createRig([audio('a', { title: 'Oliver Grant', textId: 'texto-1' })]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const router = makeRouter(false, path);
    await router.load();
    render(<RouterProvider router={router} />);
    const player = getPlayer();
    await act(async () => {
      player?.prepare('a');
      await settle();
      player?.play(['a']);
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    return router;
  }

  it('numa rota de foco não há menu, barra inferior nem mini-player, mesmo com áudio tocando', async () => {
    await withAudio('/foco');
    expect(screen.getByRole('heading', { name: 'Tela de foco' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Menu lateral' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Barra inferior' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('ao sair da rota de foco, o menu, a barra e o mini-player voltam', async () => {
    const router = await withAudio('/foco');
    await act(async () => {
      await router.navigate({ to: '/textos' });
    });
    expect(sidebar()).toBeTruthy();
    expect(bottom()).toBeTruthy();
    expect(screen.getAllByRole('region', { name: 'Player' }).length).toBeGreaterThan(0);
  });

  it('as outras rotas, o cadastro entre elas, seguem como antes', async () => {
    await withAudio('/textos');
    expect(sidebar()).toBeTruthy();
    expect(bottom()).toBeTruthy();
    cleanup();
    await renderShell(false, '/textos/novo');
    expect(sidebar()).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Barra inferior' })).toBeNull();
  });
});
