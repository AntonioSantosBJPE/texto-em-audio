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
}: {
  to: StudyRoute;
  textId: string;
  search: Search;
  canonical: Search;
}) {
  const navigate = useNavigate();
  // Os objetos nascem a cada desenho: o efeito reage ao conteúdo deles (chave, valor da URL, valor certo).
  const pairs = JSON.stringify(Object.keys(canonical).map((key) => [key, search[key] ?? null, canonical[key] ?? null]));
  useEffect(() => {
    const entries = JSON.parse(pairs) as [string, unknown, unknown][];
    if (entries.every(([, current, wanted]) => current === wanted)) return;
    const next = Object.fromEntries(entries.map(([key, , wanted]) => [key, wanted ?? undefined]));
    void navigate({ to, params: { textId }, search: next as never, replace: true, state: true });
  }, [to, textId, pairs, navigate]);
}
