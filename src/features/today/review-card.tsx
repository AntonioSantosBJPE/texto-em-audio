import { Link } from '@tanstack/react-router';
import { Pause, Play } from 'lucide-react';
import { ouvirSearchParams } from '@/domain/playlist';
import { REVIEW_CRITERION, type TodayData } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { textsLabel, totalLabel } from '@/shared/lib/labels';
import { ROUND_ACTION, STRETCHED_LINK } from '@/shared/lib/row-classes';
import { cn } from '@/shared/lib/utils';
import { useReviewPlayback } from './use-review-playback';

const OUVIR_SEARCH = ouvirSearchParams({ criterion: REVIEW_CRITERION, shuffle: true, repeat: false, order: 'number' });

// D8: os concluídos tocáveis como uma playlist embaralhada. O resto do cartão abre Ouvir com o critério na URL.
export function ReviewCard({ review }: { review: NonNullable<TodayData['review']> }) {
  const { summary, playing, toggle, button } = useReviewPlayback(review);
  return (
    <section>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">Revisar ouvindo</SectionLabel>
      <div
        className={cn(
          'relative flex items-center gap-3 rounded-[14px] border border-border bg-card p-3.5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring',
          playing && 'border-foreground/35',
        )}
      >
        <span
          aria-hidden
          className="size-12 shrink-0 rounded-[10px] border border-border bg-[repeating-linear-gradient(90deg,color-mix(in_oklab,var(--phase-concluido)_75%,transparent)_0_3px,transparent_3px_6px)]"
        />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-read text-base font-medium">
            <Link to="/ouvir" search={OUVIR_SEARCH} className={STRETCHED_LINK}>
              Concluídos
            </Link>
          </h3>
          <p className="m-0 font-mono text-[11.5px] text-muted-foreground">
            {textsLabel(summary.count)} · {totalLabel(summary.durationMs)} · embaralhado
          </p>
        </div>
        <button
          type="button"
          ref={button}
          data-player-toggle=""
          aria-label={playing ? 'Pausar a revisão' : 'Tocar a revisão'}
          onClick={toggle}
          className={cn(
            ROUND_ACTION,
            'scroll-mb-40 desk:scroll-mb-0 cursor-pointer',
            playing && 'border-foreground bg-foreground text-background hover:bg-foreground',
          )}
        >
          {playing ? (
            <Pause aria-hidden className="size-3.5 fill-current" />
          ) : (
            <Play aria-hidden className="size-3.5 fill-current" />
          )}
        </button>
      </div>
    </section>
  );
}
