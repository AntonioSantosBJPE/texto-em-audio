import { useCallback, useEffect, useState } from 'react';

// Um pedaço da tela que baixa à parte, já ao montar. À mão, e não com `lazy`: o `lazy` guarda a falha e não tenta de novo.
// `load` tenta outra vez; `importer` tem de ser estável (declarado fora do componente).
export function useLazyModule<M>(importer: () => Promise<M>) {
  const [module, setModule] = useState<M | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    void importer()
      .then(setModule)
      .catch(() => setFailed(true));
  }, [importer]);
  useEffect(load, [load]);
  return { module, failed, load };
}
