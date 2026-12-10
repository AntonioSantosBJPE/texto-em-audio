import { createFileRoute } from '@tanstack/react-router';
import { textQueryOptions } from '@/features/texts/queries';
import { TextEditorRouteError } from '@/features/texts/text-list';

export const Route = createFileRoute('/_authed/textos/$textId/editar')({
  // Abrir para editar sempre busca a versão atual: outra aba pode ter salvo depois do que está no cache.
  // Depois do primeiro Salvar o cache já traz o texto gravado e a busca só o confirma.
  loader: ({ context, params }) => context.queryClient.fetchQuery({ ...textQueryOptions(params.textId), staleTime: 0 }),
  // Voltar a editar o mesmo texto espera o loader em vez de mostrar o match antigo.
  gcTime: 0,
  errorComponent: TextEditorRouteError,
});
