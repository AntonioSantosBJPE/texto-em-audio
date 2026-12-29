import { createFileRoute } from '@tanstack/react-router';
import { textAudiosQueryOptions } from '@/features/texts/audio-queries';
import { editorPiece } from '@/features/texts/editor-code';
import { editorSearch } from '@/features/texts/editor-search';
import { textQueryOptions } from '@/features/texts/queries';
import { EditTextSkeleton, TextEditorRouteError } from '@/features/texts/text-states';

export const Route = createFileRoute('/_authed/textos/$textId/editar')({
  // ?passo=2 abre o passo das traduções, ?passo=3 o do áudio; qualquer outro valor abre o passo 1.
  validateSearch: editorSearch,
  // Abrir para editar sempre busca a versão atual: outra aba pode ter salvo depois do que está no cache.
  // Depois do primeiro Salvar o cache já traz o texto gravado e a busca só o confirma. Os áudios vêm junto, para a
  // barra de passos e o passo 3 não abrirem vazios; se falharem, o texto abre mesmo assim.
  loader: async ({ context, params }) => {
    const [text] = await Promise.all([
      context.queryClient.fetchQuery({ ...textQueryOptions(params.textId), staleTime: 0 }),
      context.queryClient.prefetchQuery({ ...textAudiosQueryOptions(params.textId), staleTime: 0 }),
    ]);
    return text;
  },
  // Voltar a editar o mesmo texto espera o loader em vez de mostrar o match antigo.
  gcTime: 0,
  // O editor chega depois (`editor-code.ts`). Sem divisão pelo roteador: o erro fica no pedaço inicial.
  component: editorPiece,
  codeSplitGroupings: [],
  // Cobre o loader e o código do editor; com ele a rota também mantém o `Suspense` (`route-chunks.ts`).
  pendingComponent: EditTextSkeleton,
  errorComponent: TextEditorRouteError,
});
