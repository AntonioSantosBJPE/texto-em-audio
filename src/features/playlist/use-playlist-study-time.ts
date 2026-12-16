import { useEffect, useRef } from 'react';
import { usePlayerState } from '@/shared/audio/use-player';
import { createStudyTimeTracker, type StudyTimeTracker } from '@/shared/study-time/study-time-tracker';

// O tempo de estudo da playlist (spec 1.10, D11): um rastreador por faixa, em modo `playlist`. Ao mudar a faixa o anterior
// entrega e solta, e outro abre; ao sair da playlist (Praticar assume o motor, fechar) entrega e solta. Só o áudio tocando
// conta, em qualquer tela; a interação sustenta o relógio (até 3 min) só com a tela Ouvir aberta (`interactive`).
export function usePlaylistStudyTime(interactive: boolean): void {
  const state = usePlayerState();
  const inPlaylist = state.playlist !== null;
  // `current` chega depois de `variantId` (carregando): sem o texto não há sessão para abrir.
  const textId = inPlaylist && state.current?.variantId === state.variantId ? state.current.textId : null;
  const variantId = textId === null ? null : state.variantId;
  const tracker = useRef<StudyTimeTracker | null>(null);
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;

  useEffect(() => {
    if (textId === null || variantId === null) return;
    const created = createStudyTimeTracker({
      textId,
      variantId,
      mode: 'playlist',
      isPlaying: (snapshot) =>
        snapshot.status === 'playing' && snapshot.variantId === variantId && snapshot.playlist !== null,
    });
    created.setInteractive(interactiveRef.current);
    tracker.current = created;
    return () => {
      created.dispose();
      tracker.current = null;
    };
  }, [textId, variantId]);

  useEffect(() => {
    tracker.current?.setInteractive(interactive);
  }, [interactive]);
}
