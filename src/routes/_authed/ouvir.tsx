import { createFileRoute } from '@tanstack/react-router';
import { ouvirSearchParams, parseOuvirSearch } from '@/domain/playlist';
import { OuvirPage } from '@/features/playlist/ouvir-page';
import { OuvirError, OuvirSkeleton } from '@/features/playlist/ouvir-states';
import { playableTextsQueryOptions } from '@/features/playlist/queries';

export const Route = createFileRoute('/_authed/ouvir')({
  // Critério, embaralhar e repetir na URL; valor inválido é ignorado (domain/playlist).
  validateSearch: (raw: Record<string, unknown>) => ouvirSearchParams(parseOuvirSearch(raw)),
  // Sempre a lista atual ao entrar; mudar o critério não busca de novo (a tela deriva tudo da mesma consulta).
  loader: ({ context }) => context.queryClient.fetchQuery({ ...playableTextsQueryOptions(), staleTime: 0 }),
  shouldReload: false,
  gcTime: 0,
  component: OuvirPage,
  pendingComponent: OuvirSkeleton,
  errorComponent: OuvirError,
});
