import { LoadFailure } from '@/shared/components/load-failure';
import { BACK_TO_CARDS_LABEL } from '@/shared/lib/cards-origin';
import type { CardsOrigin } from '@/shared/lib/history-state';
import { Button } from '@/shared/ui/button';

// Abrir a frase no texto sem rede (spec 4.5, D9): tentar de novo ou voltar à sessão, que continua guardada.
export function ConsultFailure({
  kind,
  onRetry,
  onBack,
}: {
  kind: CardsOrigin['kind'];
  onRetry: () => unknown;
  onBack: () => void;
}) {
  return (
    <>
      {/* A tela fica sem o título do texto: este é o dela. */}
      <h1 className="sr-only">Desvendar</h1>
      <LoadFailure
        heading="Não foi possível carregar o texto"
        onRetry={onRetry}
        actions={
          <Button type="button" variant="ghost" size="sm" className="max-desk:min-h-11" onClick={onBack}>
            {BACK_TO_CARDS_LABEL[kind]}
          </Button>
        }
      />
    </>
  );
}
