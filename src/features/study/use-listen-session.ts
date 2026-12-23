import { useCallback, useEffect, useRef, useState } from 'react';
import { addPlayedSpan, EMPTY_PASS, type ListenPass, passCounts } from '@/domain/listen';
import { type PlaybackRate, steppedRate } from '@/domain/practice';
import type { StudyVariant } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { BUSY_AFTER_MS } from '@/shared/audio/use-clip';
import { usePlayerState } from '@/shared/audio/use-player';
import { useAfter } from '@/shared/lib/use-after';
import { useStableCallback } from '@/shared/lib/use-stable-callback';

type PlayFromOptions = { limitMs?: number; onReached?: (positionMs: number) => void };

type Options = {
  variant: StudyVariant;
  initialRate: PlaybackRate;
  // A passada chegou ao fim cobrindo o bastante (D2, D3): guarda a escuta.
  onListen: () => void;
};

// A sessão de escuta do motor que o Praticar e o Dominar dividem: abre o áudio na velocidade da tela, mede a passada pelo
// que o elemento de fato tocou (segue com a tela bloqueada), cuida do pedido de tocar e entrega a escuta. O que cada
// tela faz com o fim do áudio (laço, repetição) fica com ela.
export function useListenSession({ variant, initialRate, onListen }: Options) {
  const state = usePlayerState();
  const [rate, setRateState] = useState<PlaybackRate>(initialRate);
  // A pessoa pediu para tocar: o "carregando" e o botão de pausa só valem depois do pedido, não na carga da sessão.
  const [requested, setRequested] = useState(false);
  // O que tocou nesta passada, vindo do elemento de áudio; zera ao chegar ao fim.
  const pass = useRef<ListenPass>(EMPTY_PASS);
  useEffect(() => {
    pass.current = EMPTY_PASS;
    return getPlayer()?.subscribePlayed((event) => {
      if (event.variantId === variant.id) pass.current = addPlayedSpan(pass.current, event.span, event.durationMs);
    });
  }, [variant.id]);
  const rateRef = useRef(rate);

  // Entra na sessão: carrega este áudio pausado, na velocidade inicial (o que tocava antes já foi pausado pela tela, que
  // guarda o ponto). Sair para o som e deixa o áudio parado no começo.
  useEffect(() => {
    const player = getPlayer();
    if (player === null) return;
    player.openSession(variant.id, { rate: rateRef.current, pauseWhenHidden: false, restorePrior: true });
    return () => player.closeSession();
  }, [variant.id]);

  const play = useStableCallback((fromMs: number, options: PlayFromOptions) => {
    const player = getPlayer();
    if (player === null) return;
    setRequested(true);
    player.playFrom(fromMs, options);
  });

  const pause = useStableCallback(() => {
    setRequested(false);
    getPlayer()?.pause();
  });

  // O áudio chegou ao fim: o pedido de tocar acabou.
  const requestEnded = useStableCallback(() => setRequested(false));

  // Fim de uma passada: conta se cobriu o bastante, zera a medição e diz se contou (D3, D15).
  const completePass = useStableCallback((): boolean => {
    const counts = passCounts(pass.current, variant.audioDurationMs ?? 0);
    pass.current = EMPTY_PASS;
    if (counts) onListen();
    return counts;
  });

  const changeRate = useStableCallback((value: PlaybackRate) => {
    rateRef.current = value;
    setRateState(value);
    getPlayer()?.setSessionRate(value);
  });
  const stepRate = useStableCallback((direction: 1 | -1) => {
    const to = steppedRate(rateRef.current, direction);
    if (to !== null) changeRate(to);
  });

  // O áudio parou fora do pedido (outro app, fone): o botão volta a "tocar".
  useEffect(() => {
    if (state.status === 'paused' || state.status === 'failed' || state.status === 'missing') setRequested(false);
  }, [state.status]);

  const busy = useAfter(requested && state.status === 'loading', BUSY_AFTER_MS);
  return {
    status: state.status,
    playing: state.status === 'playing' || (requested && state.status === 'loading'),
    busy,
    failed: state.status === 'failed',
    missing: state.status === 'missing',
    rate,
    play,
    pause,
    requestEnded,
    completePass,
    changeRate,
    stepRate,
    retry: useCallback(() => getPlayer()?.retry(), []),
  };
}
