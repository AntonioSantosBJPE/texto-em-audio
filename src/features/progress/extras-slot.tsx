import type { ProgressSummary } from '@/domain/progress/summary';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SkeletonBlock } from '@/shared/components/skeleton';
import { useLazyModule } from '@/shared/lib/use-lazy-module';

// Palavras, cards e mais ouvidos chegam à parte: fora da primeira carga da tela.
const loadExtras = () => import('./extras');

export function ExtrasSlot({ summary, tagged }: { summary: ProgressSummary; tagged: boolean }) {
  const { module, failed, load } = useLazyModule(loadExtras);
  if (module !== null) return <module.ProgressExtras summary={summary} tagged={tagged} />;
  if (failed) {
    return (
      <RetryNotice role="alert" className="mb-0 desk:col-span-2">
        <span>Não foi possível carregar palavras, cards e mais ouvidos.</span>
        <RetryButton className="max-desk:h-11" onClick={load} />
      </RetryNotice>
    );
  }
  // As alturas dos blocos, para nada pular quando eles chegam.
  return (
    <div
      role="status"
      aria-label="Carregando palavras, cards e mais ouvidos"
      aria-busy="true"
      className="grid gap-x-3.5 desk:col-span-2 desk:grid-cols-2"
    >
      <SkeletonBlock size="h-[248px] w-full desk:h-[281px]" />
      <SkeletonBlock size="h-[295px] w-full desk:h-[281px]" />
      <SkeletonBlock size="h-[395px] w-full desk:col-span-2 desk:h-[528px]" />
    </div>
  );
}
