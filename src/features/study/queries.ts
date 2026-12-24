import { type QueryClient, queryOptions } from '@tanstack/react-query';
import { preloadNotes } from '@/shared/components/markdown-notes';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { getStudyText } from './study.server';

export const studyKeys = { text: textEntityKeys.study };

// Uma consulta só para o Detalhe e o Desvendar. A chave vem de `textEntityKeys`: salvar ou apagar o texto (feature texts) a
// invalida ou a remove. Ainda assim quem abre a tela busca a versão atual no loader, com
// `fetchQuery({ ...studyTextQueryOptions(id), staleTime: 0 })` e `gcTime: 0` na rota, como a edição e a lista fazem.
// Sem retry: o aviso de falha não espera as tentativas.
export const studyTextQueryOptions = (id: string) =>
  queryOptions({ queryKey: studyKeys.text(id), queryFn: () => getStudyText({ data: { id } }), retry: false });

// O loader do Detalhe e das telas de estudo: a versão atual do texto e, se ele tem nota, o código que a desenha.
export async function loadStudyText(queryClient: QueryClient, id: string) {
  const result = await queryClient.fetchQuery({ ...studyTextQueryOptions(id), staleTime: 0 });
  const hasNotes =
    result.status === 'found' &&
    (result.text.notes.trim() !== '' ||
      result.text.variants.some((variant) => variant.sentences.some((sentence) => sentence.note.trim() !== '')));
  if (hasNotes) await preloadNotes();
  return result;
}

// Praticar e Desvendar: o texto e, junto, as palavras dele. Sem elas (falha) a leitura segue sem cores. O código das
// palavras vem por `import()`: o loader mora no pacote de entrada, que toda tela baixa (C-11).
export async function loadStudyReading(queryClient: QueryClient, id: string) {
  const words = import('@/shared/words/queries')
    .then(({ textWordsQueryOptions }) => queryClient.prefetchQuery(textWordsQueryOptions(id)))
    // Sem o pedaço, a tela pede de novo e avisa.
    .catch(() => undefined);
  const [text] = await Promise.all([loadStudyText(queryClient, id), words]);
  return text;
}
