import type { ReactNode } from 'react';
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
