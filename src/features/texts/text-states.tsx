import { useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';

// Esqueletos e erros das telas de textos. Ficam fora das telas para estarem no pedaço inicial: aparecem com a rede fora e
// enquanto o código da tela não chega.

export function TextListSkeleton() {
  return (
    <div className="grid gap-[18px]" aria-busy="true">
      <h1 className="t-page">Textos</h1>
      <div role="status" aria-label="Carregando os textos" className="grid gap-2">
        {[0, 1].map((key) => (
          <div
            key={key}
            className="grid h-[78px] content-center gap-2.5 rounded-[14px] border border-border bg-card p-4"
          >
            <i className="block h-3.5 w-[55%] rounded-md bg-muted" />
            <i className="block h-[11px] w-[32%] rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TextListError({ onRetry }: { onRetry: () => void }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Textos</h1>
    </LoadFailure>
  );
}

// Falha ao abrir o cadastro (novo ou editar): mesma tela de "Não carregou" da lista.
export function TextEditorLoadError({ onRetry }: { onRetry: () => void }) {
  return <LoadFailure heading="Não foi possível carregar o texto" onRetry={onRetry} />;
}

export function TextEditorRouteError() {
  const router = useRouter();
  return <TextEditorLoadError onRetry={() => void router.invalidate()} />;
}

export function ArchivedListError({ onRetry }: { onRetry: () => void }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Arquivados</h1>
    </LoadFailure>
  );
}
