import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from './player';
import { usePlayer, usePlayerPosition, usePlayerState } from './use-player';

function Probe() {
  const state = usePlayerState();
  const position = usePlayerPosition();
  const player = usePlayer();
  return createElement('p', null, `${state.status}|${state.variantId}|${state.queue.length}|${position}|${player}`);
}

// Roda no Node, sem `document`: é o servidor do SSR (C-04, "leitura no servidor vazia").
describe('C-04: no servidor o player não existe e os hooks leem "nada tocando"', () => {
  it('não há `document` aqui, e mesmo configurado o motor não é criado', () => {
    expect(typeof document).toBe('undefined');
    const fetchPlayable = vi.fn();
    configurePlayer(fetchPlayable);
    expect(getPlayer()).toBeNull();
    expect(getPlayer()).toBeNull();
    expect(fetchPlayable).not.toHaveBeenCalled();
    resetPlayer();
  });

  it('os hooks renderizam vazios, sem lançar', () => {
    configurePlayer(vi.fn());
    expect(renderToString(createElement(Probe))).toContain('empty|null|0|0|null');
    resetPlayer();
  });
});
