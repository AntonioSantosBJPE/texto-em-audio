import { useEffect, useRef } from 'react';
import { useWordFailures } from './use-words';
import { getWordQueue } from './word-queue';

// Escolha recusada de vez (D28): a tela já voltou ao que o servidor tem; aqui ela diz. O aviso sai na próxima escolha
// ou quando a pessoa sai da tela que o mostrou.
export function WordNotices() {
  const { failures } = useWordFailures();
  const shown = useRef(false);
  shown.current ||= failures.length > 0;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Depois do passo atual: o StrictMode desmonta e monta de novo sem a pessoa ter saído.
      queueMicrotask(() => {
        if (!mounted.current && shown.current) getWordQueue()?.dismissFailures();
      });
    };
  }, []);
  if (failures.length === 0) return null;
  return (
    <div role="alert" className="mt-3 rounded-[10px] border-2 border-destructive px-3 py-2.5 text-sm font-semibold">
      Não foi possível salvar. Tente de novo.
    </div>
  );
}
