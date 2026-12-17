import { createFileRoute } from '@tanstack/react-router';
import { todayQueryOptions } from '@/features/today/queries';
import { TodayPage } from '@/features/today/today-page';
import { TodayError, TodaySkeleton } from '@/features/today/today-states';

export const Route = createFileRoute('/_authed/')({
  // Sempre a Hoje atual ao entrar: os minutos mudam a cada sessão de estudo (spec 1.11, design 3.5).
  loader: ({ context }) => context.queryClient.fetchQuery({ ...todayQueryOptions(), staleTime: 0 }),
  gcTime: 0,
  component: TodayPage,
  pendingComponent: TodaySkeleton,
  errorComponent: TodayError,
});
