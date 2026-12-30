import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { panelKey, registerCard } from '@/shared/audio/card-presence';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { MiniPlayer } from './mini-player';

afterEach(() => {
  cleanup();
  resetPlayer();
});

type Layout = 'bar' | 'side' | 'collapsed';

async function setup(layout: Layout = 'bar') {
  const rig = createRig([
    audio('a', { title: 'Oliver Grant', variantLabel: 'Sem contrações', textId: 'texto-1' }),
    audio('b', { title: 'Kate from Leeds', variantLabel: '', textId: 'texto-2' }),
    audio('c', { title: 'Jack and Nora', textId: 'texto-3' }),
  ]);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  const root = createRootRoute({
    component: () => (
      <>
        <main id="conteudo" tabIndex={-1}>
          <h1>Conteúdo</h1>
          <Outlet />
        </main>
        <MiniPlayer layout={layout === 'collapsed' ? 'side' : layout} collapsed={layout === 'collapsed'} />
      </>
    ),
  });
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => null });
  const editor = createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => null });
  // Uma tela com botão de tocar e outra cujo loader só termina quando o teste solta: a troca de tela fica pendente.
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const leaving = createRoute({
    getParentRoute: () => root,
    path: '/com-cartao',
    component: () => (
      <button type="button" data-player-toggle="">
        Tocar do cartão
      </button>
    ),
  });
  const slow = createRoute({
    getParentRoute: () => root,
    path: '/demorada',
    loader: () => gate,
    component: () => <p>chegou</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, editor, leaving, slow]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  const player = getPlayer();
  if (!player) throw new Error('motor ausente');
  const region = () => screen.getByRole('region', { name: 'Player' });
  const playing = async (ids = ['a'], at = 0) => {
    await act(async () => {
      player.prepare(ids[at] ?? 'a');
      await settle();
      player.play(ids, at);
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
  };
  return { rig, player, region, playing, router, release };
}

describe('C-15: mini-player, cada estado do protótipo', () => {
  it('sem áudio carregado: não aparece', async () => {
    await setup();
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
  });

  it('tocando: título, tempo antes do nome da variante, pausar e fechar', async () => {
    const { rig, playing, region } = await setup();
    await playing();
    await act(async () => {
      rig.element.advance(14);
      rig.runFrame();
    });
    expect(within(region()).getByText('Oliver Grant')).toBeTruthy();
    expect(within(region()).getByText('0:14 · Sem contrações')).toBeTruthy();
    expect(within(region()).getByRole('button', { name: 'Pausar' })).toBeTruthy();
    expect(within(region()).getByRole('button', { name: 'Fechar o player' })).toBeTruthy();
    expect(within(region()).queryByRole('button', { name: 'Próximo' })).toBeNull();
  });

  it('variante sem nome: só o tempo', async () => {
    const { playing, region } = await setup();
    await playing(['b']);
    expect(within(region()).getByText('0:00')).toBeTruthy();
  });

  it('pausado: "Tocar"; terminou: tempo zerado e "Tocar" recomeça', async () => {
    const { rig, playing, region, player } = await setup();
    await playing();
    await act(async () => {
      rig.element.advance(14);
      player.pause();
    });
    expect(within(region()).getByRole('button', { name: 'Tocar' })).toBeTruthy();
    expect(within(region()).getByText('0:14 · Sem contrações')).toBeTruthy();
    await act(async () => rig.element.finish());
    expect(within(region()).getByText('0:00 · Sem contrações')).toBeTruthy();
    await userEvent.click(within(region()).getByRole('button', { name: 'Tocar' }));
    expect(player.getSnapshot().status).toBe('loading');
  });

  it('carregando: "Carregando…" avisado, com "Pausar"', async () => {
    const { rig, player, region } = await setup();
    const pending = rig.hold();
    await act(async () => player.play(['a']));
    expect(within(region()).getByRole('status').textContent).toBe('Carregando…');
    expect(within(region()).getByRole('button', { name: 'Pausar' })).toBeTruthy();
    expect(within(region()).getByText('Áudio')).toBeTruthy();
    await act(async () => {
      pending.release([audio('a', { title: 'Oliver Grant' })]);
      await settle();
    });
  });

  it('a rede caiu: "Falha ao tocar" avisado e "Tentar de novo", que volta ao mesmo ponto', async () => {
    const { rig, playing, region, player } = await setup();
    await playing();
    await act(async () => rig.element.advance(9));
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(within(region()).getByRole('alert').textContent).toBe('Falha ao tocar');
    expect(within(region()).queryByRole('button', { name: 'Pausar' })).toBeNull();
    await userEvent.click(within(region()).getByRole('button', { name: 'Tentar de novo' }));
    await act(settle);
    expect(player.getPositionMs()).toBe(9000);
  });

  it('o áudio foi apagado em outra aba: o aviso e só o "x"', async () => {
    const { player, region } = await setup();
    await act(async () => {
      player.play(['zzz']);
      await settle();
    });
    expect(within(region()).getByRole('alert').textContent).toBe('Este áudio não existe mais');
    expect(
      within(region())
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Fechar o player']);
  });

  it('com fila: "Fila · n/total" e "Próximo", que avança; no último, "Próximo" fica desligado', async () => {
    const { playing, region, player } = await setup();
    await playing(['a', 'b'], 0);
    expect(within(region()).getByText('Fila · 1/2')).toBeTruthy();
    await userEvent.click(within(region()).getByRole('button', { name: 'Próximo' }));
    await act(settle);
    expect(player.getSnapshot().index).toBe(1);
    expect(within(region()).getByText('Kate from Leeds')).toBeTruthy();
    expect(within(region()).getByRole('button', { name: 'Próximo' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('playlist com repetir: no último texto "Próximo" segue ligado e volta à primeira', async () => {
    const { region, player, rig } = await setup();
    await act(async () => {
      player.prepare('b');
      await settle();
      player.play(['a', 'b'], 1, {
        playlist: { origin: 'fase:x', repeat: true, shuffled: false, baseOrder: ['a', 'b'], rate: 1 },
      });
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    expect(within(region()).getByText('Fila · 2/2')).toBeTruthy();
    const next = within(region()).getByRole('button', { name: 'Próximo' });
    expect(next.getAttribute('aria-disabled')).not.toBe('true');
    await userEvent.click(next);
    await act(settle);
    expect(player.getSnapshot().index).toBe(0);
  });

  it('o título leva ao Detalhe do texto, na variante que toca', async () => {
    const { playing, region, router } = await setup();
    await playing();
    await userEvent.click(within(region()).getByRole('link', { name: /Oliver Grant/ }));
    expect(router.state.location.pathname).toBe('/textos/texto-1');
    expect(router.state.location.search).toEqual({ variante: 'a' });
  });

  it('no celular não aparece quando o cartão do mesmo áudio está na tela, e volta quando sai', async () => {
    const { playing } = await setup();
    await playing();
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
    let unregister: () => void = () => undefined;
    await act(async () => {
      unregister = registerCard('a');
    });
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
    await act(async () => unregister());
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
  });

  it('o cartão de outro áudio não esconde o mini-player', async () => {
    const { playing } = await setup();
    await playing();
    await act(async () => {
      registerCard('b');
    });
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
  });
});

describe('C-15: no pé do menu lateral', () => {
  it('o painel Tocando do mesmo áudio o esconde; um cartão comum (Detalhe, Praticar) não', async () => {
    const { playing } = await setup('side');
    await playing();
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
    let unregister: () => void = () => undefined;
    let plain: () => void = () => undefined;
    await act(async () => {
      plain = registerCard('a');
    });
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
    await act(async () => plain());
    await act(async () => {
      unregister = registerCard(panelKey('a'));
    });
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
    await act(async () => unregister());
    expect(screen.getByRole('region', { name: 'Player' })).toBeTruthy();
  });

  it('expandido: título, tempo, −5, tocar/pausar, +5 e fechar; os ±5 andam 5 s', async () => {
    const { rig, playing, region } = await setup('side');
    await playing();
    expect(within(region()).getByText('Oliver Grant')).toBeTruthy();
    await userEvent.click(within(region()).getByRole('button', { name: /avançar 5 segundos/ }));
    expect(rig.element.currentTime).toBe(5);
    await userEvent.click(within(region()).getByRole('button', { name: /voltar 5 segundos/ }));
    expect(rig.element.currentTime).toBe(0);
    expect(within(region()).getByRole('button', { name: 'Fechar o player' })).toBeTruthy();
  });

  it('recolhido: só tocar/pausar, com o título na dica', async () => {
    const { playing, region } = await setup('collapsed');
    await playing();
    expect(region().getAttribute('title')).toBe('Oliver Grant');
    expect(
      within(region())
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Pausar']);
  });

  it('recolhido e com falha: o botão de tentar de novo', async () => {
    const { rig, playing, region } = await setup('collapsed');
    await playing();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(within(region()).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });
});

describe('C-16: teclado, foco e anúncios', () => {
  it('tocar/pausar, próximo e fechar se alcançam e se acionam por teclado', async () => {
    const { playing, player } = await setup();
    await playing(['a', 'b']);
    await userEvent.tab();
    expect(document.activeElement?.tagName).toBe('A');
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pausar' }));
    await userEvent.keyboard('{Enter}');
    expect(player.getSnapshot().status).toBe('paused');
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Próximo' }));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar o player' }));
    await userEvent.keyboard(' ');
    expect(player.getSnapshot().status).toBe('empty');
  });

  it('fechar leva o foco ao conteúdo principal, não ao body', async () => {
    const { playing } = await setup();
    await playing();
    const close = screen.getByRole('button', { name: 'Fechar o player' });
    close.focus();
    await userEvent.click(close);
    expect(screen.queryByRole('region', { name: 'Player' })).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('conteudo'));
  });

  it('fechar leva o foco ao botão de tocar do cartão, se houver um à vista', async () => {
    const { playing } = await setup();
    await playing();
    const toggle = document.createElement('button');
    toggle.dataset.playerToggle = '';
    document.body.append(toggle);
    await userEvent.click(screen.getByRole('button', { name: 'Fechar o player' }));
    expect(document.activeElement).toBe(toggle);
    toggle.remove();
  });

  it('fechar durante uma troca de tela leva o foco ao conteúdo, que continua depois dela', async () => {
    const { playing, router, release } = await setup();
    await playing();
    await act(async () => router.history.push('/com-cartao'));
    await act(async () => router.history.push('/demorada'));
    expect(screen.getByRole('button', { name: 'Tocar do cartão' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Fechar o player' }));
    expect(document.activeElement).toBe(document.getElementById('conteudo'));
    await act(async () => release());
    await screen.findByText('chegou');
    expect(document.activeElement).toBe(document.getElementById('conteudo'));
  });

  it('troca só de parâmetros na mesma tela: o foco fica no botão do cartão', async () => {
    const { playing, router, release } = await setup();
    await playing();
    release();
    await act(async () => router.history.push('/com-cartao'));
    // Pendente só a busca: a tela, e o cartão, continuam.
    router.state.resolvedLocation = { ...router.state.location, href: '/com-cartao?antes=1' };
    await userEvent.click(screen.getByRole('button', { name: 'Fechar o player' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tocar do cartão' }));
  });

  it('"Tentar de novo" some ao ser usado e o foco vai para o botão de tocar/pausar', async () => {
    const { rig, playing } = await setup();
    await playing();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    const retry = screen.getByRole('button', { name: 'Tentar de novo' });
    retry.focus();
    await userEvent.click(retry);
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pausar' }));
  });

  it.each(['bar', 'side', 'collapsed'] as const)(
    'a falha com o foco no botão de tocar leva o foco a "Tentar de novo" (%s)',
    async (layout) => {
      const { rig, playing } = await setup(layout);
      await playing();
      screen.getByRole('button', { name: 'Pausar' }).focus();
      await act(async () => rig.element.fail());
      await act(settle);
      await act(async () => rig.element.fail());
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tentar de novo' }));
    },
  );

  it('o áudio sumir com o foco no botão de tocar leva o foco a "Fechar"', async () => {
    const { rig, playing } = await setup();
    await playing();
    screen.getByRole('button', { name: 'Pausar' }).focus();
    rig.catalog.delete('a');
    await act(async () => rig.element.fail());
    await act(settle);
    expect(screen.getByRole('alert').textContent).toBe('Este áudio não existe mais');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar o player' }));
  });

  it('quem tirou o foco do botão de propósito (para o body) não o tem de volta na falha', async () => {
    const { rig, playing } = await setup();
    await playing();
    const toggle = screen.getByRole('button', { name: 'Pausar' });
    toggle.focus();
    toggle.blur();
    await act(settle);
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
  });

  it('a falha não rouba o foco de quem está em outro lugar', async () => {
    const { rig, playing } = await setup();
    await playing();
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    screen.getByRole('button', { name: 'Pausar' }).focus();
    elsewhere.focus();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('o tempo não está em região viva; só carregando e falha são anunciados', async () => {
    const { rig, playing, region } = await setup();
    await playing();
    await act(async () => {
      rig.element.advance(7);
      rig.runFrame();
    });
    expect(within(region()).queryAllByRole('status')).toHaveLength(0);
    expect(within(region()).queryAllByRole('alert')).toHaveLength(0);
    const clock = within(region()).getByText(/^0:07/);
    expect(clock.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('sem violação de acessibilidade, nos três formatos', async () => {
    for (const layout of ['bar', 'side', 'collapsed'] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: um formato por vez; cada um monta e desmonta o motor
      const { playing } = await setup(layout);
      await playing();
      expect(await axeViolations(document.body), layout).toEqual([]);
      cleanup();
      resetPlayer();
    }
  });
});
