import { useEffect, useState } from 'react';

// Vira `true` só depois de `ms` com `on` ligado, e volta a `false` quando `on` desliga: o "carregando" que não pisca.
export function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return late;
}
