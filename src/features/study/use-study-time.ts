import { useEffect } from 'react';
import type { StudyMode } from '@/domain/phase';
import { studySessionMode } from '@/domain/study-clock';
import { createStudyTimeTracker } from '@/shared/study-time/study-time-tracker';

type Options = { textId: string; variantId: string; mode: StudyMode };

// O rastreio do tempo de estudo (spec 1.9), uma chamada em cada `Session`. O relógio e a entrega moram em
// `shared/study-time` (a playlist usa o mesmo); aqui só se liga a vida do rastreador à da tela, com a interação ligada. A
// `Session` é remontada por variante, então trocar de texto, modo ou variante entrega a sessão e abre outra.
export function useStudyTime({ textId, variantId, mode }: Options): void {
  useEffect(() => {
    const tracker = createStudyTimeTracker({
      textId,
      variantId,
      mode: studySessionMode(mode),
      isPlaying: (state) => state.status === 'playing' && state.variantId === variantId,
    });
    tracker.setInteractive(true);
    return tracker.dispose;
  }, [textId, variantId, mode]);
}
