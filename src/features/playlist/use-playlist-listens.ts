import { useEffect } from 'react';
import { addPlayedSpan, EMPTY_PASS, type ListenPass, passCounts } from '@/domain/listen';
import { getPlayer } from '@/shared/audio/player';
import { getListenQueue } from '@/shared/listen/listen';
import { sessionListens } from './session-listens';

// A escuta da playlist (spec 1.10, D10): a faixa que chega ao fim por si, com 80% realmente tocados, grava +1 escuta com
// origem `playlist`. A passada é medida pelo que o elemento tocou (mesma regra do Praticar e do Dominar) e zera sempre que a
// faixa muda: pular e voltar não soma o que se ouviu antes. Pular, trocar e fechar não chegam ao fim, então não gravam.
// `origin` é a chave da playlist que toca (`null` fora dela); playlist nova zera o "sessão n" da tela.
export function usePlaylistListens(origin: string | null): void {
  useEffect(() => {
    const player = getPlayer();
    if (origin === null || player === null) return;
    sessionListens.reset();
    let pass: ListenPass = EMPTY_PASS;
    let track = player.getSnapshot().variantId;
    const stopState = player.subscribe(() => {
      const next = player.getSnapshot().variantId;
      if (next === track) return;
      track = next;
      pass = EMPTY_PASS;
    });
    const stopPlayed = player.subscribePlayed((event) => {
      if (event.variantId !== track) return;
      pass = addPlayedSpan(pass, event.span, event.durationMs);
    });
    const stopEnded = player.subscribeTrackEnded((event) => {
      const counts = event.variantId === track && passCounts(pass, event.durationMs);
      pass = EMPTY_PASS;
      if (!counts) return;
      getListenQueue()?.enqueue({ textId: event.textId, variantId: event.variantId, source: 'playlist' });
      sessionListens.increment();
    });
    return () => {
      stopState();
      stopPlayed();
      stopEnded();
    };
  }, [origin]);
}
