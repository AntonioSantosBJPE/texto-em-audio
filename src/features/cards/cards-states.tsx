import { useRouter } from '@tanstack/react-router';
import { LoadFailure } from '@/shared/components/load-failure';

export function CardsError() {
  const router = useRouter();
  return (
    <LoadFailure heading="Não foi possível carregar os cards." onRetry={() => void router.invalidate()}>
      <h1 className="t-page">Cards</h1>
    </LoadFailure>
  );
}
