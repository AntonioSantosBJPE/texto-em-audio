import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

export function WordsTitle() {
  return <h1 className="t-page">Palavras</h1>;
}

export function WordsSkeleton() {
  return (
    <SkeletonStatus label="Carregando as palavras">
      <SkeletonBlock size="h-9 w-44" />
      <SkeletonBlock size="h-28 w-full" />
      <SkeletonBlock size="h-11 w-full" />
      <SkeletonBlock size="h-9 w-4/5" />
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <SkeletonBlock key={row} size="h-14 w-full" />
      ))}
    </SkeletonStatus>
  );
}

export function WordsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid gap-[18px]">
      <WordsTitle />
      <LoadFailure heading="Não foi possível carregar as palavras" onRetry={onRetry} />
    </div>
  );
}

// No computador, ao lado da lista, antes de escolher uma palavra.
export function NoWordOpen() {
  return (
    <p className="pt-16 text-center text-[13.5px] text-muted-foreground max-words:hidden">
      Escolha uma palavra na lista.
    </p>
  );
}
