import { useSyncExternalStore } from 'react';
import { getPlayer } from './player';
import type { PlayerEngine } from './player-engine';
import { EMPTY_PLAYER_STATE, type PlayerState } from './player-types';

const noopSubscribe = () => () => undefined;
const emptyState = () => EMPTY_PLAYER_STATE;
const zero = () => 0;

// Estado do player: muda só nas transições, nunca a cada quadro. No servidor e antes de o motor existir, "nada tocando".
export function usePlayerState(): PlayerState {
  const player = getPlayer();
  return useSyncExternalStore(player?.subscribe ?? noopSubscribe, player?.getSnapshot ?? emptyState, emptyState);
}

// Posição em ms, arredondada para baixo em `stepMs`: quem não precisa de quadro a quadro redesenha menos.
export function usePlayerPosition(stepMs = 100): number {
  const player = getPlayer();
  const read = player ? () => Math.floor(player.getPositionMs() / stepMs) * stepMs : zero;
  return useSyncExternalStore(player?.subscribePosition ?? noopSubscribe, read, zero);
}

// Os comandos (tocar, pausar, pular...). `null` no servidor: só chame de um evento do navegador.
export function usePlayer(): PlayerEngine | null {
  return getPlayer();
}
