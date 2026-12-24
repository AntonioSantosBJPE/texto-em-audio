import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Language } from '@/domain/settings';
import { countVocabulary, type VocabularyCount, vocabularyOf } from '@/domain/words/count';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { textWordsQueryOptions } from '@/shared/words/queries';
import { VocabularyCard } from './vocabulary-card';
import { VocabularyFailure, VocabularyFrame, VocabularyPlaceholder } from './vocabulary-frame';

const importBlock = () => import('./vocabulary-block');

// O vocabulário do texto no detalhe (spec 2.2, D29). É um extra: se a leitura falhar, o resto da tela segue. O cartão sai da
// carga da tela (também no HTML do servidor), com a altura certa; a entrega das palavras baixa à parte, porque na abertura o
// Detalhe passa do teto do pacote.
export function VocabularySlot({ textId, language, userId }: { textId: string; language: Language; userId: string }) {
  const { module, failed, load } = useLazyModule(importBlock);
  // O loader da rota já buscou a versão atual; uma entrega da fila a invalida e busca de novo.
  const query = useQuery({ ...textWordsQueryOptions(textId), refetchOnMount: false });
  const [live, setLive] = useState<VocabularyCount>();
  // Com a rede de volta, o bloco que não baixou tenta sozinho uma vez por falha, sem mexer no foco.
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', load, { once: true });
    return () => window.removeEventListener('online', load);
  }, [failed, load]);
  const data = query.data?.status === 'found' ? query.data : undefined;
  if (data === undefined) {
    if (!query.isError && !failed) return <VocabularyPlaceholder />;
    return (
      <VocabularyFrame>
        <VocabularyFailure onRetry={query.isError ? () => void query.refetch() : load} />
      </VocabularyFrame>
    );
  }
  // Texto sem nenhuma palavra não tem o que mostrar.
  if (data.words.length === 0) return null;
  return (
    <VocabularyFrame>
      {module !== null && (
        <module.VocabularyBlock textId={textId} language={language} userId={userId} onCount={setLive} />
      )}
      <VocabularyCard textId={textId} count={live ?? countVocabulary(vocabularyOf(data.words))} />
    </VocabularyFrame>
  );
}
