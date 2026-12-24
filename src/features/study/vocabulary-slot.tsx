import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SectionLabel } from '@/shared/components/section-label';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import type { VocabularyBlock } from './vocabulary-block';

const importBlock = () => import('./vocabulary-block');

// O bloco baixa à parte: com a entrega das palavras na abertura, o Detalhe passa do teto do pacote.
export function VocabularySlot(props: Parameters<typeof VocabularyBlock>[0]) {
  const { module, failed, load } = useLazyModule(importBlock);
  if (module !== null) return <module.VocabularyBlock {...props} />;
  if (!failed) return null;
  return (
    <section>
      <SectionLabel className="mb-2">Vocabulário</SectionLabel>
      <RetryNotice role="alert" className="mb-0">
        <span>Não foi possível carregar o vocabulário.</span>
        <RetryButton className="max-desk:h-11" onClick={load} />
      </RetryNotice>
    </section>
  );
}
