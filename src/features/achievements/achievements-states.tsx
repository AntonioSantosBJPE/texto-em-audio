import { Link, useHydrated, useRouter, useRouterState } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { MouseEvent } from 'react';
import { LoadFailure } from '@/shared/components/load-failure';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';

// Conquistas não está no menu: o "voltar" leva à tela de onde se veio, e sem ela à Hoje.
export function AchievementsTitle() {
  const router = useRouter();
  const { achievementsFrom, stampOpen } = useRouterState({ select: (state) => state.location.state });
  // O servidor não tem o `history.state`: na hidratação vale o que ele desenhou, e a origem entra logo depois.
  const from = useHydrated() ? achievementsFrom : undefined;
  // Voltando pelo histórico, o período e a tag do Progresso ficam como estavam.
  const back = (event: MouseEvent) => {
    if (from === undefined || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    router.history.go(stampOpen ? -2 : -1);
  };
  return (
    <div>
      <Link
        to={from === 'progresso' ? '/progresso' : '/'}
        onClick={back}
        className="-ml-1 flex min-h-11 w-fit items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft aria-hidden className="size-4" />
        {from === 'progresso' ? 'Progresso' : 'Hoje'}
      </Link>
      <h1 className="t-page">Conquistas</h1>
    </div>
  );
}

export function AchievementsSkeleton() {
  return (
    <div>
      <AchievementsTitle />
      <SkeletonStatus label="Carregando as conquistas">
        <SkeletonBlock size="mt-3 h-[90px] w-full desk:h-[62px]" />
        {['a', 'b', 'c'].map((key) => (
          <div key={key} className="grid">
            <SkeletonBlock size="mt-3 hidden h-3 w-[120px] desk:block" />
            <SkeletonBlock size="h-[150px] w-full desk:h-[140px]" />
          </div>
        ))}
      </SkeletonStatus>
    </div>
  );
}

export function AchievementsFailure({ onRetry }: { onRetry: () => unknown }) {
  return (
    <LoadFailure heading="Não foi possível carregar as conquistas" onRetry={onRetry}>
      <AchievementsTitle />
    </LoadFailure>
  );
}

export function AchievementsError() {
  const router = useRouter();
  return <AchievementsFailure onRetry={() => router.invalidate()} />;
}
