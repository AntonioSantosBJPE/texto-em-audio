import { useCallback, useEffect, useState } from 'react';
import { useAfter } from '@/shared/lib/use-after';
import { getPlayer } from './player';
import { usePlayerState } from './use-player';

// O "carregando" só aparece depois disto: áudio que chega logo não pisca na tela.
export const BUSY_AFTER_MS = 300;

export type Clip = { id: string; variantId: string; startMs: number | null; endMs: number | null };

// Para o trecho que esta tela pôs a tocar (a pausa do motor também vale com a URL do áudio ainda pendente: o pedido
// deixa de valer e a resposta atrasada não toca).
export function stopClip(): void {
  const player = getPlayer();
  if (player?.getSnapshot().clip) player.pause();
}

// A tela não tem mini-player: o som que tocava ao entrar ficaria sem botão de pausa. Pausa ao entrar (o motor guarda o
// ponto, e o mini-player volta ao sair) e, ao sair, o trecho que ela mesma pôs a tocar para.
export function useScreenAudio(): void {
  useEffect(() => {
    const player = getPlayer();
    const { status } = player?.getSnapshot() ?? { status: 'empty' };
    if (status === 'playing' || status === 'loading') player?.pause();
    return stopClip;
  }, []);
}

// "Ouvir" toca do início do trecho e para no fim; apertar de novo recomeça (o motor trata o trecho repetido). Trocar de
// trecho chama `stop`. O último pedido vale: o motor ignora a resposta atrasada de um pedido anterior.
export function useClip({ id, variantId, startMs, endMs }: Clip) {
  const player = usePlayerState();
  // Quem pediu o som: só ele mostra "carregando", falha ou áudio apagado.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const mine = pickedId === id && player.variantId === variantId;
  const active = mine && player.clip;
  const slow = useAfter(active && player.status === 'loading', BUSY_AFTER_MS);

  // O trecho é deste pedido: quando o que está na tela muda de fato (a URL pode andar antes da tela, e a tela troca
  // sozinha de variante) ou a tela sai, o som para, venha a troca de onde vier.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o efeito só deve rodar quando o trecho ou a variante mudam
  useEffect(() => stopClip, [id, variantId]);

  const listen = useCallback(() => {
    if (startMs === null || endMs === null) return;
    setPickedId(id);
    getPlayer()?.playClip(variantId, startMs, endMs);
  }, [id, variantId, startMs, endMs]);

  const stop = useCallback(() => {
    stopClip();
    setPickedId(null);
  }, []);

  // `within`: onde está o "Ouvir" que recebe o foco, quando a tela tem vários. `unknown` porque o `retry` também é usado
  // direto como `onClick`, que entrega o evento.
  const retry = useCallback((within?: unknown) => {
    getPlayer()?.retry();
    // O aviso (e o botão que tinha o foco) some; o foco vai para "Ouvir".
    const scope = within instanceof Element ? within : document;
    scope.querySelector<HTMLElement>('[data-listen]')?.focus();
  }, []);

  return {
    listen,
    stop,
    retry,
    // Quando o som anda, a barra acompanha; antes disso fica vazia.
    playing: active && player.status === 'playing',
    busy: active && slow,
    failed: active && player.status === 'failed',
    // O motor solta o trecho quando o áudio não existe mais: o aviso vem do status, não do trecho.
    missing: mine && player.status === 'missing',
  };
}
