import { useSyncExternalStore } from 'react';

// O mesmo ponto de quebra do tema (`desk` a partir de 621 px).
const QUERY = '(max-width: 620px)';

const subscribe = (callback: () => void) => {
  if (typeof matchMedia !== 'function') return () => undefined;
  const list = matchMedia(QUERY);
  list.addEventListener('change', callback);
  return () => list.removeEventListener('change', callback);
};
const read = () => typeof matchMedia === 'function' && matchMedia(QUERY).matches;

// A tela é a do celular? Só para o que muda a estrutura (não o estilo): no servidor e na hidratação vale "computador".
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
