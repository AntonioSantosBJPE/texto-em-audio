import { useCardShown } from './card-presence';
import { usePlayerState } from './use-player';

// O mini-player do celular está na tela? Há áudio carregado e o cartão desse áudio não está à vista. No computador ele
// mora no menu lateral e não depende disto.
export function useMobileMiniVisible(): boolean {
  const state = usePlayerState();
  const cardShown = useCardShown(state.variantId);
  return state.status !== 'empty' && !state.marking && !cardShown;
}
