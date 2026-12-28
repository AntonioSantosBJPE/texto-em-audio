import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYABLE_MAX_VARIANTS } from '@/domain/audio';
import { panelKey, useCardShown } from '@/shared/audio/card-presence';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { settle } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { playable, renderOuvir, rigFor, setPhone } from './ouvir-test-utils';

const server = vi.hoisted(() => ({ getPlayableTexts: vi.fn() }));
vi.mock('./playlist.server', () => server);

const texts = [
  playable(1, 'practicing', ['casa']),
  playable(2, 'new', ['casa', 'viagem']),
  playable(3, 'mastering', ['viagem']),
  playable(4, 'done', ['viagem']),
  playable(5, 'done', []),
];

function serve(list = texts) {
  server.getPlayableTexts.mockResolvedValue({ status: 'ok', texts: list, playbackRate: 1 });
  const rig = rigFor(list);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  return rig;
}

const queueTitles = () =>
  within(screen.getByRole('list', { name: 'Fila' }))
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('heading').textContent);
// O chip do seletor (tem `aria-pressed`); a playlist rápida de mesmo nome não tem.
const chip = (name: string) => {
  const found = screen
    .getAllByRole('button', { name: new RegExp(`^${name}`) })
    .find((b) => b.hasAttribute('aria-pressed'));
  if (!found) throw new Error(`sem chip ${name}`);
  return found;
};
const pressed = (name: string) => chip(name).getAttribute('aria-pressed');

beforeEach(() => {
  window.localStorage.clear();
  setPhone(false);
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.resetAllMocks();
});

describe('C-01/C-04: montagem e URL', () => {
  it('sem parâmetros começa em Por fase com Dominando e Concluídos marcados', async () => {
    serve();
    await renderOuvir('/ouvir?embaralhar=nao');
    expect(pressed('Dominando')).toBe('true');
    expect(pressed('Concluídos')).toBe('true');
    expect(pressed('Praticando')).toBe('false');
    expect(queueTitles()).toEqual(['Texto 3', 'Texto 4', 'Texto 5']);
    expect(screen.getByText('3 min')).toBeTruthy();
  });

  it('fase sem texto tocável não aparece como chip', async () => {
    serve();
    await renderOuvir('/ouvir');
    expect(screen.queryByRole('button', { name: /^Desvendando/ })).toBeNull();
  });

  it('escolher uma fase escreve a URL e refaz a fila; abrir o link refaz do mesmo jeito', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(chip('Praticando'));
    await waitFor(() => expect(queueTitles()).toEqual(['Texto 1', 'Texto 3', 'Texto 4', 'Texto 5']));
    expect(router.state.location.search).toMatchObject({ fases: 'praticando,dominando,concluido', embaralhar: 'nao' });
    cleanup();
    await renderOuvir('/ouvir?fases=praticando,dominando,concluido&embaralhar=nao');
    expect(queueTitles()).toEqual(['Texto 1', 'Texto 3', 'Texto 4', 'Texto 5']);
  });

  it('tirar todas as fases deixa a fila vazia, com a mensagem, e a URL guarda `fases=`', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir');
    await user.click(chip('Dominando'));
    await user.click(chip('Concluídos'));
    expect(screen.getByText('Nenhum texto nessa seleção. Escolha uma fase, tag ou textos acima.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Tocar fila' }) as HTMLButtonElement).disabled).toBe(true);
    expect(router.state.location.search).toMatchObject({ fases: '' });
  });

  it('por tags junta as escolhidas e mostra a contagem de cada tag', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: 'Por tags' }));
    expect(chip('casa').textContent).toContain('2');
    await user.click(chip('casa'));
    await user.click(chip('viagem'));
    expect(queueTitles()).toEqual(['Texto 1', 'Texto 2', 'Texto 3', 'Texto 4']);
    expect(router.state.location.search).toMatchObject({ modo: 'tags', tags: 'casa,viagem' });
  });

  it('escolher textos monta a fila com os marcados', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: 'Escolher textos' }));
    await user.click(screen.getByRole('checkbox', { name: /Texto 2/ }));
    await user.click(screen.getByRole('checkbox', { name: /Texto 5/ }));
    expect(queueTitles()).toEqual(['Texto 2', 'Texto 5']);
    expect(router.state.location.search).toMatchObject({ modo: 'textos', textos: '2,5' });
  });

  it('uma playlist rápida muda o critério sem tocar', async () => {
    const rig = serve();
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: /^#viagem/ }));
    expect(router.state.location.search).toMatchObject({ modo: 'tags', tags: 'viagem' });
    expect(queueTitles()).toEqual(['Texto 2', 'Texto 3', 'Texto 4']);
    expect(rig.element.playCalls).toBe(0);
  });

  it('conta sem texto tocável: mensagem e atalho para Textos', async () => {
    serve([]);
    await renderOuvir('/ouvir');
    expect(screen.getByText(/Nenhum texto nessa seleção/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir para Textos' })).toBeTruthy();
  });

  it('fila acima de 500 é cortada com o aviso', async () => {
    const many = Array.from({ length: PLAYABLE_MAX_VARIANTS + 3 }, (_, index) => playable(index + 1, 'done'));
    serve(many);
    await renderOuvir('/ouvir?embaralhar=nao');
    expect(queueTitles()).toHaveLength(PLAYABLE_MAX_VARIANTS);
    expect(screen.getByText('Fila limitada a 500 textos')).toBeTruthy();
  });
});

describe('C-03: editar a fila', () => {
  it('× tira o texto da fila e o total acompanha', async () => {
    serve();
    const user = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: 'Tirar o texto 004 da fila' }));
    expect(queueTitles()).toEqual(['Texto 3', 'Texto 5']);
    expect(screen.getByText('2 textos', { selector: 'span.block' })).toBeTruthy();
  });

  it('embaralhado, tirar um texto não reembaralha os outros', async () => {
    const many = Array.from({ length: 10 }, (_, index) => playable(index + 1, 'done'));
    serve(many);
    const user = userEvent.setup();
    await renderOuvir('/ouvir');
    const before = queueTitles();
    await user.click(
      screen.getByRole('button', { name: `Tirar o texto ${String(before[3]?.slice(6)).padStart(3, '0')} da fila` }),
    );
    expect(queueTitles()).toEqual(before.filter((_, index) => index !== 3));
  });

  it('com Embaralhar ligado e nada tocando a alça fica desligada, com a dica; o × segue valendo', async () => {
    serve();
    const user = userEvent.setup();
    await renderOuvir('/ouvir');
    const grip = screen.getAllByRole('button', { name: /^Reordenar o texto/ })[0] as HTMLElement;
    expect(grip.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Desligue Embaralhar para reordenar.')).toBeTruthy();
    const before = queueTitles();
    grip.focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(queueTitles()).toEqual(before);
    expect(screen.getAllByRole('button', { name: /^Tirar o texto/ }).length).toBe(3);
  });

  it('desligado o embaralhar, Alt+↓ move e o foco fica no mesmo item; a nova ordem vale ao tocar', async () => {
    const rig = serve();
    const user = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    const grip = () => screen.getByRole('button', { name: 'Reordenar o texto 003' });
    grip().focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(queueTitles()).toEqual(['Texto 4', 'Texto 3', 'Texto 5']);
    expect(document.activeElement).toBe(grip());
    expect(screen.getByText('Texto 003 na posição 2 de 3')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tocar fila' }));
    await act(settle);
    expect(getPlayer()?.getSnapshot().queue).toEqual(['v4', 'v3', 'v5']);
    expect(rig.fetchPlayable).toHaveBeenCalled();
  });

  it('trocar o critério zera a edição', async () => {
    serve();
    const user = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: 'Tirar o texto 004 da fila' }));
    await user.click(chip('Praticando'));
    expect(queueTitles()).toEqual(['Texto 1', 'Texto 3', 'Texto 4', 'Texto 5']);
  });
});

describe('C-06: foco depois de tirar', () => {
  it('a fila esvaziou: o foco vai ao título "Fila"', async () => {
    serve([playable(3, 'mastering')]);
    const u = userEvent.setup();
    await renderOuvir('/ouvir');
    screen.getByRole('button', { name: 'Tirar o texto 003 da fila' }).focus();
    await u.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Fila' })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Fila', level: 2 }));
  });

  it('a lista que vem da URL entrega o foco ao seguinte', async () => {
    serve();
    const u = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    screen.getByRole('button', { name: 'Tirar o texto 004 da fila' }).focus();
    await u.keyboard('{Enter}');
    await waitFor(() => expect(queueTitles()).toEqual(['Texto 3', 'Texto 5']));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tirar o texto 005 da fila' }));
  });
});

describe('C-02/C-05: tocar a fila (a lista acompanha o motor)', () => {
  async function startQueue(url = '/ouvir?embaralhar=nao') {
    const rig = serve();
    const user = userEvent.setup();
    const view = await renderOuvir(url);
    await user.click(screen.getByRole('button', { name: 'Tocar fila' }));
    await act(async () => {
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    return { rig, user, ...view };
  }

  it('toca a fila como playlist, com a origem do critério, e destaca a faixa; essa não tem ×', async () => {
    await startQueue();
    const state = getPlayer()?.getSnapshot();
    expect(state?.queue).toEqual(['v3', 'v4', 'v5']);
    expect(state?.playlist).toMatchObject({ origin: 'phase:mastering,done', repeat: false, shuffled: false });
    const current = screen.getByRole('listitem', { current: true });
    expect(within(current).getByRole('heading').textContent).toBe('Texto 3');
    expect(within(current).queryByRole('button', { name: /^Tirar/ })).toBeNull();
  });

  it('tirar da fila que toca muda a fila do motor sem recarregar o áudio', async () => {
    const { rig, user } = await startQueue();
    const plays = rig.element.playCalls;
    await user.click(screen.getByRole('button', { name: 'Tirar o texto 004 da fila' }));
    expect(getPlayer()?.getSnapshot().queue).toEqual(['v3', 'v5']);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    expect(rig.element.playCalls).toBe(plays);
  });

  it('com a fila tocando, arrastar vale mesmo embaralhado', async () => {
    const { user } = await startQueue('/ouvir');
    const grip = screen.getAllByRole('button', { name: /^Reordenar o texto/ })[0] as HTMLElement;
    expect(grip.getAttribute('aria-disabled')).toBe('false');
    const before = getPlayer()?.getSnapshot().queue ?? [];
    const last = screen.getAllByRole('button', { name: /^Reordenar o texto/ })[2] as HTMLElement;
    last.focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    const after = getPlayer()?.getSnapshot().queue ?? [];
    expect(after).toEqual([before[0], before[2], before[1]]);
  });

  it('mudar o critério mostra a prévia nova e a fila antiga segue tocando', async () => {
    const { user } = await startQueue();
    await user.click(chip('Praticando'));
    expect(queueTitles()).toEqual(['Texto 1', 'Texto 3', 'Texto 4', 'Texto 5']);
    expect(screen.queryByRole('listitem', { current: true })).toBeNull();
    expect(getPlayer()?.getSnapshot().queue).toEqual(['v3', 'v4', 'v5']);
  });

  it('voltar ao critério da fila que toca reencontra a fila', async () => {
    const { user } = await startQueue();
    await user.click(chip('Praticando'));
    await user.click(chip('Praticando'));
    expect(within(screen.getByRole('listitem', { current: true })).getByRole('heading').textContent).toBe('Texto 3');
  });

  it('cada "Tocar fila" embaralhado sorteia uma ordem nova', async () => {
    const many = Array.from({ length: 12 }, (_, index) => playable(index + 1, 'done'));
    const rig = serve(many);
    const user = userEvent.setup();
    await renderOuvir('/ouvir');
    const orders = new Set<string>();
    const playOnce = async () => {
      await user.click(screen.getByRole('button', { name: 'Tocar fila' }));
      await act(async () => {
        rig.element.loaded();
        rig.element.startPlayback();
        await settle();
      });
      orders.add((getPlayer()?.getSnapshot().queue ?? []).join());
    };
    await playOnce();
    await playOnce();
    await playOnce();
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe('celular: editar liga os controles', () => {
  it('sem editar não há ×; com editar aparecem ×, subir e descer', async () => {
    setPhone(true);
    serve();
    const user = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    expect(screen.queryByRole('button', { name: /^Tirar o texto/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'editar' }));
    await user.click(screen.getByRole('button', { name: 'Descer o texto 003' }));
    expect(queueTitles()).toEqual(['Texto 4', 'Texto 3', 'Texto 5']);
    await user.click(screen.getByRole('button', { name: 'Tirar o texto 005 da fila' }));
    expect(queueTitles()).toEqual(['Texto 4', 'Texto 3']);
    expect((screen.getByRole('button', { name: 'Subir o texto 004' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('acessibilidade', () => {
  it('axe sem violação: montagem por fase, por tags, escolher textos, vazio', async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderOuvir('/ouvir');
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Por tags' }));
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Escolher textos' }));
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Por fase' }));
    await user.click(chip('Dominando'));
    await user.click(chip('Concluídos'));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('axe sem violação no celular, editando', async () => {
    setPhone(true);
    serve();
    const user = userEvent.setup();
    const { container } = await renderOuvir('/ouvir');
    await user.click(screen.getByRole('button', { name: 'editar' }));
    expect(await axeViolations(container)).toEqual([]);
  });
});

// Lê a presença do cartão pelo mesmo canal do mini-player.
function cardShown(id: string) {
  let shown = false;
  const probe = render(<CardProbe id={id} onRead={(value) => (shown = value)} />);
  probe.unmount();
  return shown;
}
function CardProbe({ id, onRead }: { id: string; onRead: (shown: boolean) => void }) {
  onRead(useCardShown(id));
  return null;
}

describe('T08: Tocando', () => {
  async function start(url = '/ouvir?embaralhar=nao', phone = false) {
    setPhone(phone);
    const rig = serve();
    const user = userEvent.setup();
    const view = await renderOuvir(url);
    const panel = () => screen.getByRole('region', { name: 'Tocando' });
    const begin = async () => {
      await user.click(screen.getByRole('button', { name: phone ? 'Tocar' : 'Tocar fila' }));
      await act(async () => {
        rig.element.loaded();
        rig.element.startPlayback();
        await settle();
      });
    };
    return { rig, user, panel, begin, ...view };
  }
  const next = () => screen.getByRole('button', { name: 'Próximo texto' });

  it('antes de tocar: "Pronto para tocar" com a primeira faixa; depois, posição, título e "a seguir"', async () => {
    const { panel, begin } = await start();
    expect(within(panel()).getByText('Pronto para tocar')).toBeTruthy();
    expect(within(panel()).getByRole('heading', { name: 'Texto 3' })).toBeTruthy();
    await begin();
    expect(within(panel()).getByText('Tocando · 1 de 3')).toBeTruthy();
    expect(within(panel()).getByText('Texto 4')).toBeTruthy();
    expect(within(panel()).getByText('Texto 5')).toBeTruthy();
  });

  it('computador: o cartão do painel esconde o mini-player enquanto mostra a faixa que toca; o selo da fase fica no topo', async () => {
    const { panel, begin, unmount } = await start();
    // Parado: o painel só mostra a primeira da fila, não há faixa tocando para o mini-player ceder.
    expect(cardShown(panelKey('v3'))).toBe(false);
    const top = within(panel()).getByText('Pronto para tocar').parentElement as HTMLElement;
    expect(within(top).getByText('Dominando')).toBeTruthy();
    await begin();
    expect(cardShown(panelKey('v3'))).toBe(true);
    expect(
      within(within(panel()).getByText('Tocando · 1 de 3').parentElement as HTMLElement).getByText('Dominando'),
    ).toBeTruthy();
    expect(within(panel()).getAllByText('Dominando')).toHaveLength(1);
    unmount();
    expect(cardShown(panelKey('v3'))).toBe(false);
  });

  it('fila parada com um texto só: "A seguir" traz a nota; com repetir, a outra', async () => {
    const first = await start('/ouvir?modo=textos&textos=3&embaralhar=nao');
    expect(within(first.panel()).getByText('Fim da fila.')).toBeTruthy();
    first.unmount();
    cleanup();
    const again = await start('/ouvir?modo=textos&textos=3&embaralhar=nao&repetir=sim');
    expect(within(again.panel()).getByText('A fila recomeça do início.')).toBeTruthy();
  });

  it('fila parada com vários textos: "A seguir" lista os próximos, sem nota', async () => {
    const { panel } = await start();
    expect(within(panel()).getByText('Texto 4')).toBeTruthy();
    expect(within(panel()).queryByText('Fim da fila.')).toBeNull();
  });

  it('próximo, anterior e pausa pela tela mexem no motor', async () => {
    const { user, panel, begin, rig } = await start();
    await begin();
    await user.click(next());
    await act(async () => {
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    expect(getPlayer()?.getSnapshot().index).toBe(1);
    expect(within(panel()).getByRole('heading', { name: 'Texto 4' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Texto anterior' }));
    expect(getPlayer()?.getSnapshot().variantId).toBe('v3');
    await user.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(getPlayer()?.getSnapshot().status).toBe('paused');
  });

  it('na última faixa sem repetir, "Próximo texto" fica desligado e a fila acaba; com repetir, liga', async () => {
    const { user, begin, panel } = await start();
    await begin();
    await act(async () => {
      getPlayer()?.play(['v3', 'v4', 'v5'], 2, {
        playlist: {
          origin: 'phase:mastering,done',
          repeat: false,
          shuffled: false,
          baseOrder: ['v3', 'v4', 'v5'],
          rate: 1,
        },
      });
      await settle();
    });
    expect(next().getAttribute('aria-disabled')).toBe('true');
    expect(within(panel()).getByText('Fim da fila.')).toBeTruthy();
    await user.click(within(panel()).getByRole('button', { name: 'Repetir a fila' }));
    expect(getPlayer()?.getSnapshot().playlist?.repeat).toBe(true);
    expect(next().getAttribute('aria-disabled')).not.toBe('true');
    expect(within(panel()).getByText('A fila recomeça do início.')).toBeTruthy();
  });

  it('embaralhar ao vivo mantém a faixa que toca, reordena o resto e não recarrega o áudio', async () => {
    const many = Array.from({ length: 12 }, (_, index) => playable(index + 1, 'done'));
    const rig = serve(many);
    const user = userEvent.setup();
    await renderOuvir('/ouvir?embaralhar=nao');
    await user.click(screen.getByRole('button', { name: 'Tocar fila' }));
    await act(async () => {
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    const before = getPlayer()?.getSnapshot().queue ?? [];
    const plays = rig.element.playCalls;
    await user.click(
      within(screen.getByRole('region', { name: 'Tocando' })).getByRole('button', { name: 'Embaralhar' }),
    );
    const after = getPlayer()?.getSnapshot();
    expect(after?.playlist?.shuffled).toBe(true);
    expect(after?.variantId).toBe(before[0]);
    expect(after?.queue[0]).toBe(before[0]);
    expect([...(after?.queue ?? [])].sort()).toEqual([...before].sort());
    expect(after?.queue).not.toEqual(before);
    expect(rig.element.playCalls).toBe(plays);
  });

  it('falha ao tocar: aviso e "Tentar de novo"', async () => {
    const { rig, begin, panel } = await start();
    await begin();
    await act(async () => rig.element.fail());
    await act(settle);
    await act(async () => rig.element.fail());
    expect(within(panel()).getByText('Falha ao tocar')).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
  });

  it('2.1f: o foco vai de "Tentar de novo" ao botão de tocar e volta se falhar outra vez', async () => {
    const { rig, begin, panel, user } = await start();
    await begin();
    const fail = async () => {
      await act(async () => rig.element.fail());
      await act(settle);
      await act(async () => rig.element.fail());
    };
    await fail();
    within(panel())
      .getByRole('button', { name: /Tentar de novo/ })
      .focus();
    await user.keyboard('{Enter}');
    await act(settle);
    const toggle = panel().querySelector('[data-player-toggle]');
    expect(toggle).not.toBeNull();
    expect(document.activeElement).toBe(toggle);
    await fail();
    expect(document.activeElement).toBe(within(panel()).getByRole('button', { name: /Tentar de novo/ }));
  });

  it('celular: "Tocar" abre a vista cheia (foco no título, mini-player escondido); "Minimizar" volta ao botão', async () => {
    const { user, begin } = await start('/ouvir?embaralhar=nao', true);
    await begin();
    const view = screen.getByRole('region', { name: 'Tocando' });
    expect(document.activeElement).toBe(within(view).getByRole('heading', { name: 'Texto 3' }));
    expect(view.textContent).toContain('1 de 3');
    // O cartão da faixa está registrado: o mini-player do celular some. Um segundo registro só sobe a contagem; ao sair, solta.
    expect(cardShown('v3')).toBe(true);
    await user.click(within(view).getByRole('button', { name: 'Minimizar' }));
    expect(screen.queryByRole('region', { name: 'Tocando' })).toBeNull();
    expect(cardShown('v3')).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tocar' }));
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('celular: voltar a Ouvir com a playlist na fila abre a vista cheia; sem playlist, a montagem; no computador, nada muda', async () => {
    const first = await start('/ouvir?embaralhar=nao', true);
    // Nada tocou ainda: entra na montagem.
    expect(screen.queryByRole('button', { name: 'Minimizar' })).toBeNull();
    await first.begin();
    await first.user.click(within(first.panel()).getByRole('button', { name: 'Minimizar' }));
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy();
    // Sai de Ouvir (a fila segue no motor) e volta: já abre "Tocando".
    first.unmount();
    expect(getPlayer()?.getSnapshot().playlist).not.toBeNull();
    await renderOuvir('/ouvir?embaralhar=nao');
    const view = screen.getByRole('region', { name: 'Tocando' });
    expect(within(view).getByRole('button', { name: 'Minimizar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tocar' })).toBeNull();
    // "Minimizar" mostra a montagem.
    await first.user.click(within(view).getByRole('button', { name: 'Minimizar' }));
    expect(screen.getByRole('button', { name: 'Tocar' })).toBeTruthy();
    // No computador o painel já está ao lado: sem vista cheia.
    cleanup();
    setPhone(false);
    await renderOuvir('/ouvir?embaralhar=nao');
    expect(screen.queryByRole('button', { name: 'Minimizar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tocar fila' })).toBeTruthy();
  });

  it('axe sem violação: pronto, tocando e vista cheia do celular', async () => {
    const desk = await start();
    expect(await axeViolations(desk.container)).toEqual([]);
    await desk.begin();
    expect(await axeViolations(desk.container)).toEqual([]);
    cleanup();
    resetPlayer();
    const phone = await start('/ouvir?embaralhar=nao', true);
    await phone.begin();
    expect(await axeViolations(phone.container)).toEqual([]);
  });
});

describe('4.9 D9: mudar o filtro', () => {
  it('tira a ordem "há mais tempo" da URL e da fila, e Embaralhar segue desligado', async () => {
    serve([
      playable(1, 'done', [], { lastListenedAt: '2026-01-03T12:00:00.000Z', idleDays: 9 }),
      playable(2, 'done', [], { lastListenedAt: '2026-01-02T12:00:00.000Z', idleDays: 10 }),
      playable(3, 'mastering', []),
    ]);
    const user = userEvent.setup();
    const { router } = await renderOuvir('/ouvir?fases=concluido&embaralhar=nao&ordem=antigos');
    expect(queueTitles()).toEqual(['Texto 2', 'Texto 1']);

    await user.click(chip('Dominando'));

    await waitFor(() => expect(queueTitles()).toEqual(['Texto 1', 'Texto 2', 'Texto 3']));
    expect(router.state.location.search).not.toHaveProperty('ordem');
    expect(router.state.location.search).toMatchObject({ embaralhar: 'nao' });
    expect(screen.queryByText(/há mais tempo primeiro/)).toBeNull();
  });
});
