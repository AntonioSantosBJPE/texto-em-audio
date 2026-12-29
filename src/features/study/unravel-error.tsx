import { useHydrated, useLocation, useRouter } from '@tanstack/react-router';
import { ConsultFailure } from '@/shared/components/consult-failure';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { cardsOriginOf } from '@/shared/lib/cards-origin';
import { UnravelError } from './unravel-states';
import { useBackToCards } from './use-cards-consult';

// O erro do Desvendar: aberto pelos cards, a saída é a sessão. Mora no pedaço da tela (ver a rota), fora do pacote de
// entrada; quem chega dos cards já tem o pedaço.
export function UnravelRouteError() {
  const router = useRouter();
  const state = useLocation({ select: (location) => location.state });
  const hydrated = useHydrated();
  const backToCards = useBackToCards();
  const origin = hydrated ? cardsOriginOf(state) : null;
  if (origin === null) return <UnravelError />;
  return (
    <FocusFrame>
      <ConsultFailure kind={origin.kind} onRetry={() => router.invalidate()} onBack={backToCards} />
    </FocusFrame>
  );
}
