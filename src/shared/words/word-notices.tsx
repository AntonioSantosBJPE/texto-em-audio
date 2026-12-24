import { useWordFailures } from './use-words';

// Escolha recusada de vez (D28): a tela já voltou ao que o servidor tem; aqui ela diz. A próxima escolha apaga o aviso.
export function WordNotices() {
  const { failures } = useWordFailures();
  if (failures.length === 0) return null;
  return (
    <div role="alert" className="mt-3 rounded-[10px] border-2 border-destructive px-3 py-2.5 text-sm font-semibold">
      Não foi possível salvar. Tente de novo.
    </div>
  );
}
