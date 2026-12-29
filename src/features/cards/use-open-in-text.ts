import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import type { CardsOrigin } from '@/shared/lib/history-state';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { loadUnravel } from './unravel-chunk';

export type InText = { textId: string; variantId: string; sentenceId: string };

// Abrir uma frase dos cards no texto (spec 4.5): o Desvendar em consulta, na mesma aba.
export function useOpenInText({
  kind,
  ready,
  stamp,
  beforeLeave,
}: {
  kind: CardsOrigin['kind'];
  // Há o que abrir: o código vem já adiantado.
  ready: boolean;
  // Muda quando um toque em andamento deixa de valer (o card seguiu, o filtro mudou).
  stamp: unknown;
  // Guarda o que a volta vai precisar, logo antes de sair.
  beforeLeave: () => void;
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  const latest = useRef(stamp);
  useEffect(() => {
    latest.current = stamp;
  });
  // O código vem já na abertura, porque a rede pode cair antes do toque: o do Desvendar, para ir, e o desta tela inteira,
  // para voltar sem esperar a conferência da sessão.
  useEffect(() => {
    if (!ready) return;
    void loadUnravel(router);
    preloadScreens([router.state.location.pathname]);
  }, [ready, router]);
  // Depois do toque que navega, do "Sair" ou do voltar, a tela ainda está montada, mas o histórico já saiu dela. Um
  // segundo toque guardaria a entrada errada e empilharia outra; o pedaço que chega tarde levaria para longe.
  const here = () => router.history.location;
  const open = async ({ textId, variantId, sentenceId }: InText) => {
    if (asked.current || !here().pathname.startsWith('/cards/')) return;
    const from = here().state.__TSR_key;
    asked.current = true;
    const loaded = await loadUnravel(router);
    asked.current = false;
    // Seguiu ou saiu enquanto carregava: o toque não vale mais.
    if (latest.current !== stamp || here().state.__TSR_key !== from) return;
    setFailed(!loaded);
    if (!loaded) return;
    beforeLeave();
    await navigate({
      to: '/textos/$textId/desvendar',
      params: { textId },
      search: { variante: variantId },
      state: { cardsOrigin: { kind, sentenceId } },
    });
  };
  return { failed, open, dismiss: () => setFailed(false) };
}
