import { useCallback, useInsertionEffect, useRef } from 'react';

// Função de identidade fixa que chama sempre a versão mais recente: deixa um filho memoizado fora dos redesenhos
// do pai sem congelar o que a função enxerga.
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(callback);
  useInsertionEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
