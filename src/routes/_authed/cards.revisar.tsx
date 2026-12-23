import { createFileRoute } from '@tanstack/react-router';
import { CardsSkeleton } from '@/shared/components/cards-skeleton';

// A sessão é do lote 5.
export const Route = createFileRoute('/_authed/cards/revisar')({
  staticData: { focusMode: true },
  component: CardsSkeleton,
});
