import { createFileRoute } from '@tanstack/react-router';
import { editorPiece } from '@/features/texts/editor-code';
import { newTextDataQueryOptions } from '@/features/texts/queries';
import { NewTextSkeleton, TextEditorRouteError } from '@/features/texts/text-states';

export const Route = createFileRoute('/_authed/textos/novo')({
  // Idiomas de Ajustes e tags já usadas: sempre do servidor ao abrir "Novo texto".
  loader: ({ context }) => context.queryClient.fetchQuery({ ...newTextDataQueryOptions(), staleTime: 0 }),
  // Sem isso o roteador reaproveita o match antigo ao voltar (o loader roda depois, em segundo plano).
  gcTime: 0,
  // O editor chega depois (`editor-code.ts`). Sem divisão pelo roteador: o erro fica no pedaço inicial.
  component: editorPiece,
  codeSplitGroupings: [],
  // Cobre o loader e o código do editor; com ele a rota também mantém o `Suspense` (`route-chunks.ts`).
  pendingComponent: NewTextSkeleton,
  errorComponent: TextEditorRouteError,
});
