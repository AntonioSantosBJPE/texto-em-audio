import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect } from 'react';
import type { DeckText } from '@/domain/review-queue';
import { parseScope, type ReviewScope, resolveScope, scopeParams } from '@/domain/review-scope';

// O escopo da URL contra os textos lidos: tag ou texto que sumiu sai dele, e a URL é reescrita. `loaded` falso (a releitura
// falhou) não reescreve nada.
export function useScope(path: '/cards' | '/cards/revisar', texts: readonly DeckText[], loaded: boolean) {
  const asked = parseScope(useSearch({ strict: false }) as Record<string, unknown>);
  const resolved = resolveScope(asked, texts);
  const navigate = useNavigate();
  const stale = loaded && JSON.stringify(scopeParams(asked)) !== JSON.stringify(scopeParams(resolved.scope));
  const setScope = (scope: ReviewScope) => void navigate({ to: path, search: scopeParams(scope), replace: true });
  useEffect(() => {
    if (stale) setScope(resolved.scope);
  });
  return { ...resolved, setScope };
}
