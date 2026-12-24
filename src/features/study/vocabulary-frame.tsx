import { type ReactNode, useId } from 'react';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SectionLabel } from '@/shared/components/section-label';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

export function VocabularyFrame({ children }: { children: ReactNode }) {
  return (
    <section>
      <SectionLabel className="mb-2">Vocabulário</SectionLabel>
      {children}
    </section>
  );
}

// A altura do bloco mais comum (com "revisar triagem"), igual no computador e no celular: o que vem abaixo não pula quando ele
// chega. `e2e/detalhe-vocabulario.e2e.ts` mede.
export const VOCABULARY_HEIGHT = 'h-[206px]';

export function VocabularyPlaceholder() {
  return (
    <VocabularyFrame>
      <SkeletonStatus label="Carregando o vocabulário">
        <SkeletonBlock size={`mb-0 w-full ${VOCABULARY_HEIGHT}`} />
      </SkeletonStatus>
    </VocabularyFrame>
  );
}

// O Detalhe pode mostrar outro "Tentar de novo" ao mesmo tempo: o nome deste leva a falha junto.
export function VocabularyFailure({ onRetry }: { onRetry: () => void }) {
  const retry = useId();
  const what = useId();
  return (
    <div className={VOCABULARY_HEIGHT}>
      <RetryNotice role="alert" className="mb-0">
        <span id={what}>Não foi possível carregar o vocabulário.</span>
        <RetryButton id={retry} aria-labelledby={`${retry} ${what}`} className="max-desk:h-11" onClick={onRetry} />
      </RetryNotice>
    </div>
  );
}
