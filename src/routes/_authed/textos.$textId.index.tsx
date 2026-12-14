import { createFileRoute } from '@tanstack/react-router';
import { DetailPage } from '@/features/study/detail-page';
import { DetailError, DetailSkeleton } from '@/features/study/detail-states';
import { studyTextQueryOptions } from '@/features/study/queries';
import { detailSearch } from '@/features/study/schemas';

export const Route = createFileRoute('/_authed/textos/$textId/')({
  validateSearch: detailSearch,
  // Abrir o texto sempre busca a versão atual: a edição salva sem avisar esta consulta. Voltar para cá (botão Voltar do
  // navegador) também: sem `gcTime: 0` o roteador reaproveitaria a tela antiga e atualizaria por trás.
  loader: ({ context, params }) =>
    context.queryClient.fetchQuery({ ...studyTextQueryOptions(params.textId), staleTime: 0 }),
  // Trocar de variante muda só a URL: não busca de novo. Entrar na tela ou invalidar (Tentar de novo) busca.
  shouldReload: false,
  gcTime: 0,
  component: DetailRoute,
  pendingComponent: DetailSkeleton,
  errorComponent: DetailError,
});

function DetailRoute() {
  const { textId } = Route.useParams();
  const { variante } = Route.useSearch();
  return <DetailPage textId={textId} variante={variante} />;
}
