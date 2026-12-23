import { useCallback, useEffect, useState } from 'react';

// Um pedaço da tela que baixa à parte, já ao montar. À mão, e não com `lazy`: o `lazy` guarda a falha e não tenta de novo.
// `load` tenta outra vez; `importer` tem de ser estável (declarado fora do componente).
export function useLazyModule<M>(importer: () => Promise<M>) {
  const [module, setModule] = useState<M | null>(null);
  // A falha continua enquanto tenta de novo: o aviso, com o foco no botão, não sai da tela antes de o pedaço chegar.
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    setLoading(true);
    void importer()
      .then((loaded) => {
        setModule(loaded);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [importer]);
  useEffect(load, [load]);
  return { module, failed, loading, load };
}
