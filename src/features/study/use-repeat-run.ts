import { useEffect, useReducer, useRef, useState } from 'react';
import {
  afterPass,
  clockElapsedMs,
  clockSetPlaying,
  EMPTY_CLOCK,
  EMPTY_RUN,
  type PlayClock,
  type RepeatMode,
  type RepeatRun,
} from '@/domain/repeat';
import { getPlayer } from '@/shared/audio/player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import type { useListenSession } from './use-listen-session';

type Session = ReturnType<typeof useListenSession>;

type Options = {
  session: Session;
  mode: RepeatMode;
  durationMs: number;
};

type Progress = { run: RepeatRun; done: boolean };
const START: Progress = { run: EMPTY_RUN, done: false };

// A repetição do Dominar (spec 1.8, D3 a D5): cada vez que o áudio chega ao fim soma a vez (e a escuta, se cobriu o
// bastante) e recomeça, até acabar por N ou por X minutos. O fim só se decide quando a vez termina. O tempo dos X minutos
// é o do relógio de parede enquanto o áudio toca, lido de eventos do elemento: continua com a tela escondida.
export function useRepeatRun({ session, mode, durationMs }: Options) {
  const [progress, setProgress] = useState<Progress>(START);
  const progressRef = useRef(progress);
  const clock = useRef<PlayClock>(EMPTY_CLOCK);
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  const write = (next: Progress) => {
    progressRef.current = next;
    setProgress(next);
  };
  const reset = () => {
    clock.current = clockSetPlaying(EMPTY_CLOCK, getPlayer()?.getSnapshot().status === 'playing', Date.now());
    if (progressRef.current !== START) write(START);
  };

  // O relógio anda só com o áudio tocando: carregar, pausar, falhar e chegar ao fim o param.
  useEffect(() => {
    const player = getPlayer();
    if (player === null) return;
    const sync = () => {
      clock.current = clockSetPlaying(clock.current, player.getSnapshot().status === 'playing', Date.now());
    };
    sync();
    return player.subscribe(sync);
  }, []);

  // Trocar de modo (N ↔ X) zera a contagem; mudar o valor, não (vale na hora que a vez termina).
  const kind = mode.kind;
  const previousKind = useRef(kind);
  useEffect(() => {
    if (previousKind.current === kind) return;
    previousKind.current = kind;
    reset();
  });

  // A contagem regressiva da tela: só desenha, com a página visível. Quem decide o fim é o relógio, não este intervalo.
  useEffect(() => {
    if (kind !== 'minutes' || progress.done) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') redraw();
    }, 1000);
    return () => clearInterval(timer);
  }, [kind, progress.done]);

  const reached = useStableCallback(() => {
    const player = getPlayer();
    if (player === null) return;
    session.requestEnded();
    const counted = session.completePass();
    // O relógio já parou: chegar ao fim tira o áudio de `playing` antes de este aviso chegar.
    const result = afterPass(mode, progressRef.current.run, counted, clockElapsedMs(clock.current, Date.now()));
    write({ run: result.run, done: result.done });
    if (result.done) {
      player.seekTo(0);
      return;
    }
    session.play(0, { onReached: reached });
  });

  const start = () => {
    const position = getPlayer()?.getPositionMs() ?? 0;
    // Parado no fim (pulou até lá): começa de novo, como o botão de tocar do motor faz depois de um fim.
    session.play(position >= durationMs ? 0 : position, { onReached: reached });
  };

  // "Ouvir mais": zera a contagem e o relógio e toca do começo.
  const again = useStableCallback(() => {
    clock.current = EMPTY_CLOCK;
    write(START);
    session.play(0, { onReached: reached });
  });

  const toggle = useStableCallback(() => {
    if (progressRef.current.done) again();
    else if (session.playing) session.pause();
    else start();
  });

  const skipBack = useStableCallback(() => getPlayer()?.skipBack());
  const skipForward = useStableCallback(() => getPlayer()?.skipForward());

  return {
    run: progress.run,
    done: progress.done,
    elapsedMs: clockElapsedMs(clock.current, Date.now()),
    toggle,
    again,
    skipBack,
    skipForward,
  };
}
