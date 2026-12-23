import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { LoadFailure } from '@/shared/components/load-failure';

export function CardsFailure({ children }: { children?: ReactNode }) {
  const router = useRouter();
  return (
    <LoadFailure heading="Não foi possível carregar os cards." onRetry={() => void router.invalidate()}>
      {children}
    </LoadFailure>
  );
}

export function CardsError() {
  return (
    <CardsFailure>
      <h1 className="t-page">Cards</h1>
    </CardsFailure>
  );
}
