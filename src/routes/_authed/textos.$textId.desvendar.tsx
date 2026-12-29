import { createFileRoute } from '@tanstack/react-router';
import { loadStudyReading } from '@/features/study/queries';
import { unravelSearch } from '@/features/study/search';
import { UnravelRouteError } from '@/features/study/unravel-error';
import { UnravelPage } from '@/features/study/unravel-page';
import { UnravelSkeleton } from '@/features/study/unravel-states';

export const Route = createFileRoute('/_authed/textos/$textId/desvendar')({
  validateSearch: unravelSearch,
  // Tela de estudo: a casca tira menu, barra e mini-player.
  staticData: { focusMode: true },
  // Abrir a tela busca a versão atual do texto (a edição salva sem avisar esta consulta); sem `gcTime: 0` o roteador
  // reaproveitaria a tela antiga ao voltar.
  loader: ({ context, params }) => loadStudyReading(context.queryClient, params.textId),
  // Trocar de frase muda só a URL: não busca de novo. Entrar na tela ou invalidar (Tentar de novo) busca.
  shouldReload: false,
  gcTime: 0,
  component: UnravelRoute,
  pendingComponent: UnravelSkeleton,
  errorComponent: UnravelRouteError,
});

function UnravelRoute() {
  const { textId } = Route.useParams();
  const { variante, frase } = Route.useSearch();
  return <UnravelPage textId={textId} variante={variante} frase={frase} />;
}
