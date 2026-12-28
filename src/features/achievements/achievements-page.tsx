import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { ACHIEVEMENTS, type Achievement, lastAchievement, nextAchievement } from '@/domain/achievements';
import { ProgressBar } from '@/shared/components/progress-bar';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { retryKeepingFocus } from '@/shared/lib/retry-focus';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { mediaHook } from '@/shared/lib/use-phone';
import { AchievementsFailure, AchievementsSkeleton, AchievementsTitle } from './achievements-states';
import { earnedDays } from './catalog';
import { achievementsQueryOptions } from './queries';
import { StampDetail } from './stamp-detail';
import { StampGrid } from './stamp-grid';

const importSheet = () => import('./stamp-sheet');
// Abaixo disto o painel não cabe ao lado da grade com o menu aberto: o carimbo abre em gaveta.
const useSheet = mediaHook('(max-width: 899px)');

export function AchievementsPage() {
  // Chave que não é do catálogo é ignorada.
  const { carimbo } = useSearch({ strict: false }) as { carimbo?: string };
  const chosen = ACHIEVEMENTS.find((item) => item.key === carimbo)?.key ?? null;
  const navigate = useNavigate();
  const router = useRouter();
  const state = useRouterState({ select: (router_) => router_.location.state });
  const sheet = useSheet();
  const lazy = useLazyModule(importSheet);
  const query = useQuery(achievementsQueryOptions());
  const { data } = query;

  if (data === undefined) {
    return query.isError ? <AchievementsFailure onRetry={() => query.refetch()} /> : <AchievementsSkeleton />;
  }

  // Abrir empilha; trocar de carimbo usa a mesma entrada.
  const select = (key: Achievement['key']) =>
    void navigate({
      to: '/conquistas',
      search: { carimbo: key },
      replace: chosen !== null,
      resetScroll: false,
      state: { ...state, stampOpen: chosen === null || state.stampOpen === true },
    });
  // Fechar volta a entrada que abriu; aberta direto pela URL, só tira o carimbo dela.
  const close = () => {
    if (state.stampOpen) router.history.back();
    else void navigate({ to: '/conquistas', search: {}, replace: true, resetScroll: false });
  };

  const days = earnedDays(data.earned);
  const find = (key: string | undefined) => ACHIEVEMENTS.find((item) => item.key === key);
  // Sem escolhido, o painel mostra o ganho mais recente ou, sem nenhum, o mais próximo.
  const shown =
    find(chosen ?? lastAchievement(data.earned)?.key) ?? nextAchievement(data.earned, data.progress) ?? undefined;
  const count = days.size;
  return (
    <div>
      <AchievementsTitle />
      {query.isError && (
        <RetryNotice role="alert" className="mt-3 mb-0">
          <span>Não foi possível carregar</span>
          <RetryButton
            className="max-desk:h-11"
            data-retry="achievements"
            onClick={(event) =>
              void retryKeepingFocus(event.currentTarget, () => query.refetch(), '[data-retry="achievements"]')
            }
          />
        </RetryNotice>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-7 min-[900px]:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div className="mt-3 flex flex-wrap items-center gap-3.5 rounded-[14px] border border-border bg-card px-4 py-3.5 shadow-card">
            <span className="font-read text-[30px] leading-none font-medium whitespace-nowrap">
              {count}
              <small className="ml-[5px] font-mono text-xs font-medium text-muted-foreground">
                de {ACHIEVEMENTS.length} carimbos
              </small>
            </span>
            <ProgressBar value={count} max={ACHIEVEMENTS.length} aria-hidden className="h-1.5 min-w-20 flex-1" />
            <span className="text-[13px] text-muted-foreground">Carimbos guardam marcos, não pontos.</span>
          </div>
          <StampGrid
            days={days}
            progress={data.progress}
            selected={sheet ? chosen : (shown?.key ?? null)}
            sheet={sheet}
            onSelect={select}
          />
        </div>
        {!sheet && shown && (
          <aside
            aria-label="Detalhe do carimbo"
            aria-live="polite"
            className="sticky top-6 mt-3 rounded-[14px] border border-border bg-card p-[22px] shadow-card max-[899px]:hidden"
          >
            <StampDetail
              item={shown}
              day={days.get(shown.key)}
              progress={data.progress}
              title={(name, className) => <h2 className={className}>{name}</h2>}
            />
          </aside>
        )}
      </div>
      {sheet && lazy.module && (
        <lazy.module.StampSheet
          item={find(chosen ?? undefined) ?? null}
          day={chosen === null ? undefined : days.get(chosen)}
          progress={data.progress}
          onClose={close}
          returnFocus={() => document.querySelector<HTMLElement>(`[data-stamp="${chosen}"]`)}
        />
      )}
      {sheet && chosen !== null && !lazy.module && lazy.failed && (
        <RetryNotice role="alert" className="mt-3">
          <span>Não foi possível abrir o carimbo.</span>
          <RetryButton className="max-desk:h-11" onClick={lazy.load} />
        </RetryNotice>
      )}
    </div>
  );
}
