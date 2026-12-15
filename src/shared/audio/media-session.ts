import type { PlayerEngine } from './player-engine';

type ActionDetails = { seekTime?: number | null | undefined };
type ActionHandler = ((details: ActionDetails) => void) | null;

// O pedaço da Media Session de que o motor depende (tela bloqueada, fone, teclas de mídia).
export interface MediaSessionLike {
  metadata: unknown;
  playbackState: 'none' | 'paused' | 'playing';
  setActionHandler(action: string, handler: ActionHandler): void;
  setPositionState?(state: { duration: number; position: number; playbackRate: number }): void;
}

const attempt = (action: () => void) => {
  try {
    action();
  } catch {
    // Navegador que não conhece a ação ou recusa o valor: o resto segue funcionando.
  }
};

// Liga o motor à Media Session: título, nome da variante, posição, tocar, pausar, ±5 s e, com fila, próxima e anterior.
// Sem suporte (`session` nulo), não faz nada. Devolve quem desliga.
export function bindMediaSession(
  engine: PlayerEngine,
  session: MediaSessionLike | null,
  createMetadata: (init: { title: string; artist: string }) => unknown,
): () => void {
  if (session === null) return () => undefined;
  const media = session;

  const setHandler = (action: string, handler: ActionHandler) => attempt(() => media.setActionHandler(action, handler));
  setHandler('play', () => engine.resume());
  setHandler('pause', () => engine.pause());
  // Marcando, pular de ponto e de faixa tiraria a marcação do lugar: a tela bloqueada só oferece tocar e pausar.
  const setSeekHandlers = (marking: boolean) => {
    setHandler('seekbackward', marking ? null : () => engine.skipBack());
    setHandler('seekforward', marking ? null : () => engine.skipForward());
    setHandler(
      'seekto',
      marking
        ? null
        : (details) => {
            if (typeof details.seekTime === 'number') engine.seekTo(details.seekTime * 1000);
          },
    );
  };
  let seekMarking = false;
  setSeekHandlers(false);

  let shownId: string | null = null;
  let queued = false;

  const syncState = () => {
    const { status, current, queue, session: inSession } = engine.getSnapshot();
    if (inSession !== seekMarking) {
      seekMarking = inSession;
      setSeekHandlers(inSession);
    }
    // Título e nome da variante podem mudar com o mesmo áudio tocando (texto salvo com título novo).
    const shown = current ? `${current.audioFileId}\u0000${current.title}\u0000${current.variantLabel}` : null;
    if (shown !== shownId) {
      shownId = shown;
      attempt(() => {
        media.metadata = current ? createMetadata({ title: current.title, artist: current.variantLabel }) : null;
      });
    }
    attempt(() => {
      media.playbackState =
        status === 'empty'
          ? 'none'
          : status === 'paused' || status === 'failed' || status === 'missing'
            ? 'paused'
            : 'playing';
    });
    const hasQueue = queue.length > 1;
    if (hasQueue !== queued) {
      queued = hasQueue;
      setHandler('nexttrack', hasQueue ? () => engine.next() : null);
      setHandler('previoustrack', hasQueue ? () => engine.previous() : null);
    }
    syncPosition();
  };

  const syncPosition = () => {
    const { current } = engine.getSnapshot();
    if (!current || !media.setPositionState) return;
    const position = Math.min(engine.getPositionMs(), current.durationMs);
    attempt(() =>
      media.setPositionState?.({
        duration: current.durationMs / 1000,
        position: position / 1000,
        playbackRate: engine.getRate(),
      }),
    );
  };

  syncState();
  const stopState = engine.subscribe(syncState);
  const stopTimeline = engine.subscribeTimeline(syncPosition);
  return () => {
    stopState();
    stopTimeline();
    for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'nexttrack', 'previoustrack']) {
      setHandler(action, null);
    }
    attempt(() => {
      media.metadata = null;
      media.playbackState = 'none';
    });
  };
}
