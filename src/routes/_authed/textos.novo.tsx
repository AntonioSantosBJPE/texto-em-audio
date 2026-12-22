import { createFileRoute } from '@tanstack/react-router';
import { newTextDataQueryOptions } from '@/features/texts/queries';
import { TextEditorRouteError } from '@/features/texts/text-list';

export const Route = createFileRoute('/_authed/textos/novo')({
  // Idiomas de Ajustes e tags já usadas: sempre do servidor ao abrir "Novo texto".
  loader: ({ context }) => context.queryClient.fetchQuery({ ...newTextDataQueryOptions(), staleTime: 0 }),
  // Sem isso o roteador reaproveita o match antigo ao voltar (o loader roda depois, em segundo plano).
  gcTime: 0,
  errorComponent: TextEditorRouteError,
  // Sem isso, carregar o `errorComponent` adiantado tira o `Suspense` da rota e remonta a tela (`route-chunks.ts`).
  wrapInSuspense: true,
});
