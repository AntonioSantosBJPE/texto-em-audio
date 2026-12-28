import { useCallback } from 'react';
import { MAIN_CONTENT_ID } from '@/shared/components/mini-player';

// Para o bloco que pode sumir com o foco dentro (a releitura o tirou, ou a pessoa o dispensou): o foco vai para o
// conteúdo, não para o `body`. A limpeza do `ref` roda antes de o nó sair da página.
export function useKeepFocus() {
  return useCallback((block: HTMLElement | null) => {
    return () => {
      if (block?.contains(document.activeElement))
        document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
    };
  }, []);
}
