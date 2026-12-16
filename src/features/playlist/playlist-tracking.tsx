import { useEffect, useRef } from 'react';
import { usePlayerState } from '@/shared/audio/use-player';
import { NoticeRegion, useNotice } from '@/shared/components/notice-region';
import { usePlaylistListens } from './use-playlist-listens';
import { usePlaylistStudyTime } from './use-playlist-study-time';

export const skippedMessage = (count: number) =>
  count === 1 ? '1 áudio não existe mais e foi pulado' : `${count} áudios não existem mais e foram pulados`;

// O rastreio global da playlist (design 1.10, 3.4), montado uma vez no layout autenticado: conta em qualquer tela, não depende
// de a tela Ouvir existir. Só age com a fila sendo uma playlist; na sessão do Praticar e do Dominar o motor desliga a
// playlist e cada tela volta a ser a única dona do relógio e da escuta. `interactive`: a rota atual é a tela Ouvir (D11).
export function PlaylistTracking({ interactive }: { interactive: boolean }) {
  const state = usePlayerState();
  const origin = state.playlist?.origin ?? null;
  usePlaylistListens(origin);
  usePlaylistStudyTime(interactive);

  const { notice, show } = useNotice();
  const seenSkipped = useRef(state.skipped);
  useEffect(() => {
    const added = state.skipped - seenSkipped.current;
    seenSkipped.current = state.skipped;
    if (added > 0) show({ kind: 'info', message: skippedMessage(added) });
  }, [state.skipped, show]);

  return <NoticeRegion layout notice={notice} />;
}
