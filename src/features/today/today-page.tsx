import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { formatTodayHeading } from '@/domain/today';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { DueCards } from './due-cards';
import { FocusCard } from './focus-card';
import { FreshText } from './fresh-text';
import { GoalCard } from './goal-card';
import { OthersList } from './others-list';
import { todayQueryOptions } from './queries';
import { ReviewCard } from './review-card';
import { StaleNotice } from './stale-notice';
import { TodayTitle } from './today-states';
import { useRefreshToday } from './use-refresh-today';

// Sem nenhum texto não arquivado: a meta continua visível, e o convite para cadastrar o primeiro.
function FirstText() {
  return (
    <div className="mt-5 grid justify-items-center gap-2.5 rounded-[14px] border border-border bg-card px-5 py-[34px] text-center shadow-card desk:py-[60px]">
      <b className="font-read text-[21px] leading-[1.25] font-medium">Cadastre seu primeiro texto</b>
      <Link to="/textos/novo" className={cn(buttonVariants(), 'min-h-11')}>
        <Plus aria-hidden />
        Novo texto
      </Link>
    </div>
  );
}

const importNotices = () => import('./today-notices');

// O que a Hoje mostra dos carimbos. Vem pela rota: uma feature não importa outra.
export type TodayStamps = { cards: ReactNode; dot: ReactNode; window: (bandClear: boolean) => ReactNode };

export function TodayPage({ userId, stamps }: { userId: string; stamps?: TodayStamps | undefined }) {
  const { data, isRefetchError, isFetching, refetch } = useSuspenseQuery(todayQueryOptions());
  useRefreshToday(data.pendingAtRead);
  // Falhando o pedaço, a Hoje segue sem os avisos (D9).
  const { module: notices, failed: noNotices } = useLazyModule(importNotices);
  // A janela do carimbo espera a faixa da meta sair; sem os avisos, não há faixa.
  const [bandBusy, setBandBusy] = useState(true);
  return (
    <div>
      <p className="m-0 font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted-foreground uppercase">
        {formatTodayHeading(data.nowIso, data.timezone)}
      </p>
      <TodayTitle className="mt-1 mb-4 desk:mb-[18px]" dot={stamps?.dot} />
      {isRefetchError && <StaleNotice retrying={isFetching} onRetry={() => refetch()} />}
      {notices && <notices.TodayNotices data={data} userId={userId} onBand={setBandBusy} />}
      <GoalCard
        minutes={data.minutes}
        goalMinutes={data.goalMinutes}
        streak={data.streak}
        wave={data.wave}
        week={data.week}
      />
      {data.hasTexts ? (
        // Estreito: destaque, cards, texto novo, outros e revisão em fila. Computador: destaque, cards e revisão à esquerda; texto
        // novo, outros e carimbos à direita.
        <div className="lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-7">
          {data.focus && (
            <div className="lg:col-start-1 lg:row-start-1">
              <FocusCard kind={data.focus.kind} text={data.focus.text} />
            </div>
          )}
          {data.cards && (
            <div className="lg:col-start-1 lg:row-start-2">
              <DueCards cards={data.cards} />
            </div>
          )}
          {(data.fresh || data.others.length > 0 || stamps) && (
            <div className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
              {data.fresh && <FreshText text={data.fresh} />}
              {data.others.length > 0 && <OthersList others={data.others} />}
              {stamps?.cards}
            </div>
          )}
          {data.review && (
            <div className="lg:col-start-1 lg:row-start-3">
              <ReviewCard review={data.review} />
            </div>
          )}
        </div>
      ) : (
        <>
          <FirstText />
          {stamps?.cards}
        </>
      )}
      {stamps?.window(noNotices || (notices !== null && !bandBusy))}
    </div>
  );
}
