import { useHydrated, useLocation, useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { cardsOriginOf } from '@/shared/lib/cards-origin';
import type { CardsOrigin } from '@/shared/lib/history-state';

// De onde o Desvendar foi aberto. `fromCards` vale desde o primeiro desenho e desliga a gravação; `origin` só depois da
// hidratação, porque o HTML do servidor não conhece o estado do histórico.
export function useCardsOrigin(textId: string): { fromCards: boolean; origin: CardsOrigin | null } {
  const location = useLocation();
  const hydrated = useHydrated();
  const current = cardsOriginOf(location.state);
  const [kept, setKept] = useState(current);
  // Ao sair, o histórico já é o da próxima entrada com a tela ainda montada: ler dele gravaria a posição na despedida.
  const here = location.pathname.endsWith(`/textos/${textId}/desvendar`);
  if (here && (current?.kind !== kept?.kind || current?.sentenceId !== kept?.sentenceId)) setKept(current);
  return { fromCards: kept !== null, origin: hydrated ? kept : null };
}

// Volta à sessão sem empilhar: a entrada anterior é ela. Um segundo toque antes de sair voltaria duas.
export function useBackToCards(): () => void {
  const router = useRouter();
  const left = useRef(false);
  return () => {
    if (left.current) return;
    left.current = true;
    router.history.back();
  };
}
