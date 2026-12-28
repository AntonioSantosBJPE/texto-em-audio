import { createFileRoute } from '@tanstack/react-router';
import { AchievementsPage } from '@/features/achievements/achievements-page';
import { AchievementsError, AchievementsSkeleton } from '@/features/achievements/achievements-states';

export const Route = createFileRoute('/_authed/conquistas')({
  // Só o formato: o que não é chave do catálogo a tela ignora. Assim o catálogo não vai no JavaScript de toda rota.
  validateSearch: (raw: Record<string, unknown>): { carimbo?: string } =>
    typeof raw.carimbo === 'string' ? { carimbo: raw.carimbo } : {},
  // Entra com o que houver no cache; a tela relê ao montar.
  // A consulta vem sob demanda, fora da primeira tela do app; se não baixar, a rota mostra a falha com "Tentar de novo".
  loader: async ({ context }) => {
    const { achievementsQueryOptions } = await import('@/features/achievements/queries');
    await context.queryClient.ensureQueryData(achievementsQueryOptions());
  },
  // Escolher um carimbo não passa pelo loader.
  shouldReload: false,
  gcTime: 0,
  component: AchievementsPage,
  pendingComponent: AchievementsSkeleton,
  errorComponent: AchievementsError,
  codeSplitGroupings: [['component', 'pendingComponent', 'errorComponent']],
});
