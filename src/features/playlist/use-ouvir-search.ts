import { useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { type OuvirSearch, ouvirSearchParams, parseOuvirSearch } from '@/domain/playlist';

// O critério, embaralhar e repetir moram na URL de /ouvir (arquitetura §4). Escrever parte da URL de agora, não da de quando a
// função nasceu: dois cliques seguidos não se desfazem.
export function useOuvirSearch() {
  const router = useRouter();
  const raw = useRouterState({ select: (state) => state.location.search });
  const search = useMemo(() => parseOuvirSearch(raw as Record<string, unknown>), [raw]);
  const change = useCallback(
    (patch: Partial<OuvirSearch>) => {
      const next = { ...parseOuvirSearch(router.state.location.search as Record<string, unknown>), ...patch };
      void router.navigate({ to: '/ouvir', search: ouvirSearchParams(next), replace: true });
    },
    [router],
  );
  return { search, change };
}
