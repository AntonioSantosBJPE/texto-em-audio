import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import {
  currentSentenceIndex,
  firstTimedIndex,
  isTimed,
  neighborSentenceIndex,
  type PlaybackRate,
} from '@/domain/practice';
import type { StudyVariant } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { useListenSession } from './use-listen-session';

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
  const session = useListenSession({ variant, initialRate, onListen });
  const { playing } = session;
  // A frase que se repete (ou `null`): ligar o laço pega a frase que toca; anterior, próxima e clique levam o laço junto.
  const [loopIndex, setLoopState] = useState<number | null>(null);
  const loopRef = useRef<number | null>(null);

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
      session.requestEnded();
      // Passada completa: conta se cobriu o bastante, para e volta ao começo; a próxima parte do zero (D3, D15).
      session.completePass();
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
    const looping = timedAt(loopRef.current);
    let from = position();
    if (looping !== null && (from < looping.startMs || from >= looping.endMs)) from = looping.startMs;
    session.play(from, optionsFor(loopRef.current));
  });

  const toggle = useStableCallback(() => (playing ? session.pause() : play()));

  // Pula para o início da frase. Tocando (ou pedindo `andPlay`, o clique), segue tocando dali; parado, só muda o ponto.
  const jumpTo = useStableCallback((index: number, andPlay: boolean) => {
    const target = timedAt(index);
    const player = getPlayer();
    if (target === null || player === null) return;
    if (loopRef.current !== null) setLoop(index);
    if (andPlay || playing) {
      session.play(target.startMs, optionsFor(loopRef.current));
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

  return {
    status: session.status,
    playing,
    busy: session.busy,
    failed: session.failed,
    missing: session.missing,
    rate: session.rate,
    loopIndex,
    toggle,
    jumpTo,
    previous,
    next,
    toggleLoop,
    changeRate: session.changeRate,
    stepRate: session.stepRate,
    retry: session.retry,
  };
}
