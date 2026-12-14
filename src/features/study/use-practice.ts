import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { addPlayedSpan, EMPTY_PASS, type ListenPass, passCounts } from '@/domain/listen';
import {
  currentSentenceIndex,
  firstTimedIndex,
  isTimed,
  neighborSentenceIndex,
  type PlaybackRate,
  steppedRate,
} from '@/domain/practice';
import type { StudyVariant } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerState } from '@/shared/audio/use-player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { BUSY_AFTER_MS } from './use-sentence-audio';

type Sentences = StudyVariant['sentences'];

// A frase se tem tempo (só ela pode ser tocada ou repetida), senão `null`.
function timedSentence(sentences: Sentences, index: number | null) {
  const sentence = index === null ? undefined : sentences[index];
  return sentence !== undefined && isTimed(sentence) ? sentence : null;
}

const noopSubscribe = () => () => undefined;

// A frase que acende: lida da posição do áudio, mas só avisa a tela quando o número muda (não a cada quadro).
export function useCurrentSentence(sentences: Sentences): number | null {
  const player = getPlayer();
  return useSyncExternalStore(
    player?.subscribePosition ?? noopSubscribe,
    () => (player === null ? null : currentSentenceIndex(sentences, player.getPositionMs())),
    () => null,
  );
}

function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return late;
}

type Options = {
  variant: StudyVariant;
  initialRate: PlaybackRate;
  // A passada chegou ao fim cobrindo o bastante (D2, D3): guarda a escuta.
  onListen: () => void;
};

// Controla o motor de áudio para o Praticar: sessão com velocidade e tom preservado, tocar de um ponto, laço de uma frase.
// A tela só pede (tocar, pular, repetir); o som vem do elemento do motor, único no app.
export function usePractice({ variant, initialRate, onListen }: Options) {
  const sentences = variant.sentences;
  const state = usePlayerState();
  const [rate, setRateState] = useState<PlaybackRate>(initialRate);
  // A frase que se repete (ou `null`): ligar o laço pega a frase que toca; anterior, próxima e clique levam o laço junto.
  const [loopIndex, setLoopState] = useState<number | null>(null);
  // A pessoa pediu para tocar: o "carregando" e o botão de pausa só valem depois do pedido, não na carga da sessão.
  const [requested, setRequested] = useState(false);
  const loopRef = useRef<number | null>(null);
  // O que tocou nesta passada, vindo do elemento de áudio (continua com a tela bloqueada); zera ao chegar ao fim.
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
    player.enterMarking(variant.id, rateRef.current, { keepPlayingHidden: true });
    return () => player.exitMarking();
  }, [variant.id]);

  const position = () => getPlayer()?.getPositionMs() ?? 0;
  const timedAt = (index: number | null) => timedSentence(sentences, index);
  const optionsFor = (index: number | null) => {
    const looping = timedAt(index);
    return looping === null ? { onReached: reached } : { limitMs: looping.endMs, onReached: reached };
  };

  // O que acontece quando o áudio para sozinho: o fim do áudio, ou o fim da frase que se repete.
  const reached = useStableCallback(() => {
    const player = getPlayer();
    if (player === null) return;
    if (player.getSnapshot().ended) {
      setRequested(false);
      // Passada completa: conta se cobriu o bastante, para e volta ao começo; a próxima parte do zero (D3, D15).
      const counts = passCounts(pass.current, variant.audioDurationMs ?? 0);
      pass.current = EMPTY_PASS;
      if (counts) onListen();
      player.seekTo(0);
      return;
    }
    const looping = timedAt(loopRef.current);
    if (looping !== null) player.playFrom(looping.startMs, optionsFor(loopRef.current));
  });

  const arm = useCallback(
    (index: number | null) => {
      const looping = timedSentence(sentences, index);
      // Sem laço o limite some, mas o aviso do fim do áudio continua.
      getPlayer()?.setLimit(looping?.endMs ?? null, reached);
    },
    [sentences, reached],
  );

  const setLoop = useCallback(
    (index: number | null) => {
      loopRef.current = index;
      setLoopState(index);
      arm(index);
    },
    [arm],
  );

  // Toca da posição atual; com o laço ligado e a posição fora da frase, começa pela frase.
  const play = useStableCallback(() => {
    const player = getPlayer();
    if (player === null) return;
    setRequested(true);
    const looping = timedAt(loopRef.current);
    let from = position();
    if (looping !== null && (from < looping.startMs || from >= looping.endMs)) from = looping.startMs;
    player.playFrom(from, optionsFor(loopRef.current));
  });

  const pause = useStableCallback(() => {
    setRequested(false);
    getPlayer()?.pause();
  });

  const playing = state.status === 'playing' || (requested && state.status === 'loading');
  const toggle = useStableCallback(() => (playing ? pause() : play()));

  // Pula para o início da frase. Tocando (ou pedindo `andPlay`, o clique), segue tocando dali; parado, só muda o ponto.
  const jumpTo = useStableCallback((index: number, andPlay: boolean) => {
    const target = timedAt(index);
    const player = getPlayer();
    if (target === null || player === null) return;
    if (loopRef.current !== null) setLoop(index);
    if (andPlay || playing) {
      setRequested(true);
      player.playFrom(target.startMs, optionsFor(loopRef.current));
    } else {
      player.seekTo(target.startMs);
    }
  });

  const shown = () => currentSentenceIndex(sentences, position()) ?? firstTimedIndex(sentences);
  const step = useStableCallback((direction: 1 | -1) => {
    const from = shown();
    if (from === null) return;
    const to = neighborSentenceIndex(sentences, from, direction);
    if (to !== null) jumpTo(to, false);
  });
  const previous = useCallback(() => step(-1), [step]);
  const next = useCallback(() => step(1), [step]);

  const toggleLoop = useStableCallback(() => {
    if (loopRef.current !== null) {
      setLoop(null);
      return;
    }
    const index = shown();
    if (index !== null) setLoop(index);
  });

  const changeRate = useStableCallback((value: PlaybackRate) => {
    rateRef.current = value;
    setRateState(value);
    getPlayer()?.setMarkingRate(value);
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
    playing,
    busy,
    failed: state.status === 'failed',
    missing: state.status === 'missing',
    rate,
    loopIndex,
    toggle,
    jumpTo,
    previous,
    next,
    toggleLoop,
    changeRate,
    stepRate,
    retry: useCallback(() => getPlayer()?.retry(), []),
  };
}
