import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from './player';
import { audio, createRig, settle } from './player-test-kit';
import { usePlayer, usePlayerPosition, usePlayerState } from './use-player';

const A = audio('a');

afterEach(() => resetPlayer());

function Probe({ onRender }: { onRender: () => void }) {
  onRender();
  const state = usePlayerState();
  const position = usePlayerPosition(1000);
  const player = usePlayer();
  return (
    <div>
      <p data-testid="estado">{`${state.status}|${state.current?.title ?? '-'}|${position}`}</p>
      <button type="button" onClick={() => player?.toggle()}>
        tocar
      </button>
    </div>
  );
}

describe('hooks do player no navegador', () => {
  it('o motor é um só para o app inteiro, criado ao primeiro uso', () => {
    expect(getPlayer()).toBeNull();
    configurePlayer(vi.fn());
    const first = getPlayer();
    expect(first).not.toBeNull();
    expect(getPlayer()).toBe(first);
  });

  it('o estado muda nas transições; a posição só redesenha ao mudar de segundo', async () => {
    const rig = createRig([A]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const renders = vi.fn();
    render(<Probe onRender={renders} />);
    expect(screen.getByTestId('estado').textContent).toBe('empty|-|0');
    const player = getPlayer();
    if (!player) throw new Error('motor ausente');

    await act(async () => {
      player.prepare('a');
      await settle();
      player.play(['a']);
      rig.element.loaded();
      rig.element.startPlayback();
    });
    expect(screen.getByTestId('estado').textContent).toBe('playing|Título a|0');

    const before = renders.mock.calls.length;
    await act(async () => {
      for (let frame = 0; frame < 30; frame++) {
        rig.element.advance(0.016);
        rig.runFrame();
      }
    });
    // 0,48 s em 30 quadros: nada a redesenhar com resolução de 1 s.
    expect(renders.mock.calls.length).toBe(before);
    await act(async () => {
      rig.element.advance(0.6);
      rig.runFrame();
    });
    expect(screen.getByTestId('estado').textContent).toBe('playing|Título a|1000');

    await act(async () => player.pause());
    expect(screen.getByTestId('estado').textContent).toContain('paused|');
  });
});
