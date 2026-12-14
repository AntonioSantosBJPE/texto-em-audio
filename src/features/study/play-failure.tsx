import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

// Falhou ao tocar a frase (ou o áudio foi apagado): o aviso aparece e o resto da tela continua.
export function PlayFailure({
  missing,
  onRetry,
  className,
}: {
  missing: boolean;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'mb-2 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-destructive/45 px-3 py-[9px] text-[13.5px]',
        className,
      )}
    >
      {missing ? (
        <span>
          <b>Este áudio não existe mais.</b> Envie outro na edição do texto.
        </span>
      ) : (
        <>
          <span>Não foi possível tocar. Confira a conexão.</span>
          <Button variant="outline" size="sm" className="max-desk:min-h-11" onClick={onRetry}>
            Tentar de novo
          </Button>
        </>
      )}
    </div>
  );
}
