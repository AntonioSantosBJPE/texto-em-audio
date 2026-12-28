import { createFileRoute, useRouteContext } from '@tanstack/react-router';
import { todayQueryOptions } from '@/features/today/queries';
import { TodayPage } from '@/features/today/today-page';
import { TodayError, TodaySkeleton } from '@/features/today/today-states';

// Pelo contexto sem `from`: o teste monta esta rota num roteador próprio, sem o `_authed`.
function Today() {
  const { user } = useRouteContext({ strict: false }) as { user: { id: string } };
  return <TodayPage userId={user.id} />;
}

export const Route = createFileRoute('/_authed/')({
  // Sempre a Hoje atual ao entrar: os minutos mudam a cada sessão de estudo (spec 1.11, design 3.5).
  loader: ({ context }) => context.queryClient.fetchQuery({ ...todayQueryOptions(), staleTime: 0 }),
  gcTime: 0,
  component: Today,
  pendingComponent: TodaySkeleton,
  errorComponent: TodayError,
});
