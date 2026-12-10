import { createFileRoute } from '@tanstack/react-router';
import { textQueryOptions } from '@/features/texts/queries';

export const Route = createFileRoute('/_authed/textos/$textId/editar')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(textQueryOptions(params.textId)),
  // Voltar a editar o mesmo texto espera o loader em vez de mostrar o match antigo.
  gcTime: 0,
});
