import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

type StudyRoute =
  | '/textos/$textId'
  | '/textos/$textId/praticar'
  | '/textos/$textId/desvendar'
  | '/textos/$textId/dominar';

type Search = Record<string, string | number | undefined>;

// Valor estranho, variante apagada ou o padrão escrito por extenso: a URL passa a dizer o que a tela mostra. Troca a
// entrada, sem empilhar, e guarda de onde se veio. `canonical` traz todas as chaves que a tela manda na URL.
export function useCanonicalSearch({
  to,
  textId,
  search,
  canonical,
  enabled = true,
}: {
  to: StudyRoute;
  textId: string;
  search: Search;
  canonical: Search;
  // Falso enquanto a tela ainda não sabe o que mostrar (o Desvendar, ao retomar).
  enabled?: boolean;
}) {
  const navigate = useNavigate();
  // Os objetos nascem a cada desenho: o efeito reage ao conteúdo deles (chave, valor da URL, valor certo).
  const pairs = JSON.stringify(Object.keys(canonical).map((key) => [key, search[key] ?? null, canonical[key] ?? null]));
  useEffect(() => {
    if (!enabled) return;
    const entries = JSON.parse(pairs) as [string, unknown, unknown][];
    if (entries.every(([, current, wanted]) => current === wanted)) return;
    const next = Object.fromEntries(entries.map(([key, , wanted]) => [key, wanted ?? undefined]));
    // Sem rolar: é a mesma tela, e a lista de frases já rolou até a atual.
    void navigate({ to, params: { textId }, search: next as never, replace: true, state: true, resetScroll: false });
  }, [to, textId, pairs, navigate, enabled]);
}
