import { Link } from '@tanstack/react-router';
import { ouvirSearchParams } from '@/domain/playlist';
import { REVIEW_CRITERION, type TodayData } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { textsLabel, totalLabel } from '@/shared/lib/labels';
import { FIRST_SEED, reviewPlan } from './review-plan';

const OUVIR_SEARCH = ouvirSearchParams({ criterion: REVIEW_CRITERION, shuffle: true, repeat: false });

// D8: os concluídos tocáveis como uma playlist embaralhada. O resto do cartão abre Ouvir com o critério na URL.
export function ReviewCard({ review }: { review: NonNullable<TodayData['review']> }) {
  const { summary } = reviewPlan(review.items, FIRST_SEED, review.playbackRate);
  return (
    <section>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">Revisar ouvindo</SectionLabel>
      <div className="relative flex items-center gap-3 rounded-[14px] border border-border bg-card p-3.5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring">
        <span
          aria-hidden
          className="size-12 shrink-0 rounded-[10px] border border-border bg-[repeating-linear-gradient(90deg,color-mix(in_oklab,var(--phase-concluido)_75%,transparent)_0_3px,transparent_3px_6px)]"
        />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 font-read text-base font-medium">
            <Link
              to="/ouvir"
              search={OUVIR_SEARCH}
              className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
            >
              Concluídos
            </Link>
          </h3>
          <p className="m-0 font-mono text-[11.5px] text-muted-foreground">
            {textsLabel(summary.count)} · {totalLabel(summary.durationMs)} · embaralhado
          </p>
        </div>
      </div>
    </section>
  );
}
