import { useSyncExternalStore } from 'react';

// Só para o que muda a estrutura (não o estilo): no servidor e na hidratação vale "não casa" (computador).
export function mediaHook(query: string): () => boolean {
  const subscribe = (callback: () => void) => {
    if (typeof matchMedia !== 'function') return () => undefined;
    const list = matchMedia(query);
    list.addEventListener('change', callback);
    return () => list.removeEventListener('change', callback);
  };
  const read = () => typeof matchMedia === 'function' && matchMedia(query).matches;
  return () => useSyncExternalStore(subscribe, read, () => false);
}

// A tela é a do celular? O mesmo ponto de quebra do tema (`desk` a partir de 621 px).
export const useIsPhone = mediaHook('(max-width: 620px)');
