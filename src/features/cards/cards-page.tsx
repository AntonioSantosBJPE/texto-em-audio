import { Link } from '@tanstack/react-router';
import { useEffect } from 'react';
import type { ReviewLimits } from '@/domain/review-queue';
import { LoadFailure } from '@/shared/components/load-failure';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { cardsLabel, nextReviewWhen } from './next-review';
import { Share } from './share';
import { useReviewDeck } from './use-review-deck';
import { WaitingNotice } from './waiting-notice';

const PANEL = 'rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-5';
const HEADING = 'm-0 font-sans text-[15px] font-semibold';
const SENTENCE = 'm-0 mb-2 font-read text-2xl leading-[1.35]';
const WIDE = 'mt-3 min-h-11 w-full';
const NEW_DOT = 'bg-[var(--phase-desvendar)]';
const REVIEW_DOT = 'bg-muted-foreground/55';

function Today({ newCount, reviewCount, limits }: { newCount: number; reviewCount: number; limits: ReviewLimits }) {
  const total = newCount + reviewCount;
  return (
    <>
      <p className="m-0 my-2 font-read text-[48px] leading-none font-medium desk:text-[56px]">
        {total}
        <small className="ml-2 text-base text-muted-foreground">{total === 1 ? 'card' : 'cards'}</small>
      </p>
      <div aria-hidden="true" className="mb-2 flex h-2 overflow-hidden rounded-full bg-muted">
        <Share count={newCount} className={NEW_DOT} />
        <Share count={reviewCount} className={REVIEW_DOT} />
      </div>
      <p className="m-0 flex gap-4 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <i className={cn('size-2 rounded-full', NEW_DOT)} />
          {newCount === 1 ? '1 novo' : `${newCount} novos`}
        </span>
        <span className="flex items-center gap-1.5">
          <i className={cn('size-2 rounded-full', REVIEW_DOT)} />
          {reviewCount === 1 ? '1 revisão' : `${reviewCount} revisões`}
        </span>
      </p>
      <Link to="/cards/revisar" className={cn(buttonVariants(), WIDE)}>
        Revisar {cardsLabel(total)}
      </Link>
      <p className="m-0 mt-2 text-center text-[12px] text-muted-foreground">
        até {limits.newPerDay} novos e {limits.reviewsPerDay} revisões por dia
      </p>
    </>
  );
}

export function CardsPage() {
  const { queue, deck, isRefetchError, refetch } = useReviewDeck();
  // A sessão não está no menu, então o app não a adianta: sem os pedaços dela (o da falha também), abri-la sem rede
  // mostraria a falha geral em vez da dos cards.
  useEffect(() => preloadScreens(['/cards/revisar']), []);
  return (
    <div className="max-w-[520px]">
      <h1 className="t-page mb-4 desk:mb-[18px]">Cards</h1>
      <WaitingNotice />
      {isRefetchError && (
        <div className="mb-3.5">
          <LoadFailure heading="Não foi possível carregar os cards." onRetry={() => void refetch()} />
        </div>
      )}
      <section className={PANEL} aria-label="Revisão de hoje">
        {deck.totalCards === 0 ? (
          <>
            <p className={SENTENCE}>Você ainda não tem cards.</p>
            <p className="m-0 text-[13px] text-muted-foreground">
              Abra um texto e adicione as frases que quer lembrar.
            </p>
            <Link to="/textos" className={cn(buttonVariants(), WIDE)}>
              Ir para Textos
            </Link>
          </>
        ) : (
          <>
            <h2 className={HEADING}>Revisão de hoje</h2>
            {queue.cards.length > 0 ? (
              <Today newCount={queue.newCount} reviewCount={queue.reviewCount} limits={deck.limits} />
            ) : (
              <>
                <p className={cn(SENTENCE, 'mt-3')}>Nada para revisar agora.</p>
                {deck.next && (
                  <p className="m-0 text-[13px] text-muted-foreground">
                    Próxima revisão: {nextReviewWhen(deck.next)}, {cardsLabel(deck.next.count)}.
                  </p>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
