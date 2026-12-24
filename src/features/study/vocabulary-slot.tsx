import { useEffect } from 'react';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import type { VocabularyBlock } from './vocabulary-block';
import { VocabularyFailure, VocabularyFrame, VocabularyPlaceholder } from './vocabulary-frame';

const importBlock = () => import('./vocabulary-block');

// O bloco baixa à parte: com a entrega das palavras na abertura, o Detalhe passa do teto do pacote.
export function VocabularySlot(props: Parameters<typeof VocabularyBlock>[0]) {
  const { module, failed, load } = useLazyModule(importBlock);
  // Com a rede de volta, o bloco que não baixou tenta sozinho uma vez por falha, sem mexer no foco.
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', load, { once: true });
    return () => window.removeEventListener('online', load);
  }, [failed, load]);
  if (module !== null) return <module.VocabularyBlock {...props} />;
  if (!failed) return <VocabularyPlaceholder />;
  return (
    <VocabularyFrame>
      <VocabularyFailure onRetry={load} />
    </VocabularyFrame>
  );
}
