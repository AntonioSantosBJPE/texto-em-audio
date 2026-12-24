import { useEffect, useRef } from 'react';
import { useWordFailures } from './use-words';
import { getWordQueue } from './word-queue';

// Quantos avisos de recusa estão na tela: um pode dar lugar a outro (o do quadro ao da página) sem a pessoa ter saído.
let onScreen = 0;

// Escolha recusada de vez (D28): a tela já voltou ao que o servidor tem; aqui ela diz. O aviso sai na próxima escolha
// ou quando a pessoa sai da tela que o mostrou.
export function WordNotices() {
  const { failures } = useWordFailures();
  const shown = useRef(false);
  shown.current ||= failures.length > 0;
  useEffect(() => {
    onScreen += 1;
    return () => {
      onScreen -= 1;
      // Depois do passo atual: o StrictMode desmonta e monta de novo sem a pessoa ter saído.
      queueMicrotask(() => {
        if (onScreen === 0 && shown.current) getWordQueue()?.dismissFailures();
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
