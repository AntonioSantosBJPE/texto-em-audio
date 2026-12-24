import { useRouter } from '@tanstack/react-router';
import { BackToTexts } from '@/shared/components/back-to-texts';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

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

export function TextListError({ onRetry }: { onRetry: () => unknown }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Textos</h1>
    </LoadFailure>
  );
}

// Falha ao abrir o cadastro (novo ou editar): mesma tela de "Não carregou" da lista.
export function TextEditorLoadError({ onRetry }: { onRetry: () => unknown }) {
  return <LoadFailure heading="Não foi possível carregar o texto" onRetry={onRetry} />;
}

export function TextEditorRouteError() {
  const router = useRouter();
  return <TextEditorLoadError onRetry={() => router.invalidate()} />;
}

export function ArchivedListError({ onRetry }: { onRetry: () => unknown }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Arquivados</h1>
    </LoadFailure>
  );
}

// O mesmo título no esqueleto e no editor, para a troca não deslocar o cabeçalho.
export function EditorTitle({ isNew }: { isNew: boolean }) {
  return <h1 className="t-display mt-1 max-desk:text-[28px]">{isNew ? 'Novo texto' : 'Editar texto'}</h1>;
}

// O rótulo não leva `mb`: o padrão do `SkeletonBlock` já é o vão dele até a caixa.
function FieldSkeleton({
  label,
  box = 'h-10 max-desk:h-11',
  hidden,
}: {
  label: string;
  box?: string;
  hidden?: boolean;
}) {
  return (
    <div className={hidden ? 'max-desk:hidden' : undefined}>
      <SkeletonBlock size={`h-2.75 rounded-sm ${label}`} />
      <SkeletonBlock size={`mb-0 ${box}`} />
    </div>
  );
}

// Enquanto o editor não chega (o código dele é sob demanda, ver `editor-code.ts`): cabeçalho de verdade e o miolo no
// formato do passo 1.
function TextEditorSkeleton({ isNew }: { isNew: boolean }) {
  return (
    <div className="grid content-start gap-4.5">
      <header>
        <BackToTexts />
        <EditorTitle isNew={isNew} />
      </header>
      <SkeletonStatus label="Carregando">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4.5 max-desk:gap-4">
          <div className="flex gap-1.5 desk:gap-2">
            {[1, 2, 3].map((step) => (
              <div key={step} className="min-w-0 flex-1">
                <SkeletonBlock size="mb-0 h-14 rounded-xl" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <FieldSkeleton label="w-11" />
            <FieldSkeleton label="w-13" />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 desk:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
            <FieldSkeleton label="w-26" />
            <FieldSkeleton label="w-24" />
            <FieldSkeleton label="w-9" hidden />
          </div>
          <FieldSkeleton label="w-13" box="h-8 w-35" />
          <FieldSkeleton label="w-24" box="h-60 rounded-xl" />
        </div>
      </SkeletonStatus>
    </div>
  );
}

export function NewTextSkeleton() {
  return <TextEditorSkeleton isNew />;
}

export function EditTextSkeleton() {
  return <TextEditorSkeleton isNew={false} />;
}
