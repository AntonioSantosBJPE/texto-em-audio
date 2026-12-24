import { type QueryClient, type QueryKey, queryOptions } from '@tanstack/react-query';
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

// Quanto as palavras podem segurar a tela depois que o texto chegou: o bastante para as cores virem no HTML no caso comum.
const WORDS_WAIT_MS = 300;

// Praticar e Desvendar: o texto e, junto, as palavras dele. As cores são um extra: sem as palavras (falha ou demora) a tela
// abre só com o texto, e elas entram quando chegarem. O código das palavras vem por `import()`: o loader mora no pacote de
// entrada, que toda tela baixa (C-11).
export async function loadStudyReading(queryClient: QueryClient, id: string) {
  let key: QueryKey | undefined;
  const words = import('@/shared/words/queries')
    .then(({ textWordsQueryOptions }) => {
      const options = textWordsQueryOptions(id);
      key = options.queryKey;
      return queryClient.prefetchQuery(options);
    })
    // Sem o pedaço, a tela pede de novo e avisa.
    .catch(() => undefined)
    .then(() => true);
  const text = await loadStudyText(queryClient, id);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(resolve, WORDS_WAIT_MS, false);
  });
  const arrived = await Promise.race([words, late]);
  clearTimeout(timer);
  // No servidor, a consulta pendente iria no HTML e o documento só fecharia (e a tela só hidrataria) com a resposta: ela
  // sai do cache, e o navegador pede de novo.
  if (!arrived && typeof window === 'undefined' && key !== undefined) queryClient.removeQueries({ queryKey: key });
  return text;
}
