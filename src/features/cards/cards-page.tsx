import { Link } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import type { DeckCard, ReviewDeck, ScopedQueue } from '@/domain/review-queue';
import { type ReviewScope, scopeParams } from '@/domain/review-scope';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { LoadFailure } from '@/shared/components/load-failure';
import { plural } from '@/shared/lib/labels';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { FreeSlot } from './free-slot';
import { HardLine } from './hard-line';
import { cardsLabel, nextReviewWhen } from './next-review';
import { NumbersError } from './numbers-error';
import { ScopeChips } from './scope-chips';
import { Share } from './share';
import { useReviewDeck } from './use-review-deck';
import { useScope } from './use-scope';
import { AnswersStorageNotice, WaitingNotice } from './waiting-notice';

const PANEL = 'rounded-[14px] border border-border bg-card p-4 shadow-card desk:p-5';
const HEADING = 'm-0 font-sans text-[15px] font-semibold';
const SENTENCE = 'm-0 mb-2 font-read text-2xl leading-[1.35]';
const WIDE = 'mt-3 min-h-11 w-full';
const REVIEW_ID = 'revisao-de-hoje';
const importNumbers = () => import('./numbers-panel');
type QueueFor = (textIds: readonly string[] | null) => ScopedQueue<DeckCard>;
const NEW_DOT = 'bg-[var(--phase-desvendar)]';
const REVIEW_DOT = 'bg-muted-foreground/55';

// O que o limite cortou no escopo.
function leftLine({ leftNew, leftReviews }: ScopedQueue<unknown>): string | null {
  const parts = [
    leftNew > 0 ? plural(leftNew, 'novo', 'novos') : null,
    leftReviews > 0 ? plural(leftReviews, 'revisão', 'revisões') : null,
  ].filter((part) => part !== null);
  if (parts.length === 0) return null;
  return `${parts.join(' e ')} ${leftNew + leftReviews === 1 ? 'fica' : 'ficam'} para amanhã`;
}

function Count({ newCount, reviewCount }: { newCount: number; reviewCount: number }) {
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
          {plural(newCount, 'novo', 'novos')}
        </span>
        <span className="flex items-center gap-1.5">
          <i className={cn('size-2 rounded-full', REVIEW_DOT)} />
          {plural(reviewCount, 'revisão', 'revisões')}
        </span>
      </p>
    </>
  );
}

const DIALOG_DESCRIPTIONS = {
  tag: 'Só aparecem tags com cards. O número é o que há para hoje.',
  texts: 'Só aparecem textos com cards. O número é o que há para hoje.',
};

const emptyScope = (scope: ReviewScope) => {
  if (scope.kind === 'tag') return `Nada para revisar em #${scope.tag}.`;
  if (scope.kind === 'texts' && scope.numbers.length === 1) return 'Nada para revisar neste texto.';
  return 'Nada para revisar nos textos escolhidos.';
};

function TodayPanel({ deck, queueFor, loaded }: { deck: ReviewDeck; queueFor: QueueFor; loaded: boolean }) {
  const { scope, textIds, setScope } = useScope('/cards', deck.texts, loaded);
  const all = queueFor(null);
  const queue = textIds === null ? all : queueFor(textIds);
  const total = queue.cards.length;
  const left = queue.leftNew + queue.leftReviews;
  // Sem nada em "Todos", os avisos falam do dia inteiro; com algo em "Todos", do escopo.
  const state = total > 0 ? 'due' : all.cards.length > 0 ? 'scope' : 'day';
  const cut = state === 'day' ? all.leftNew + all.leftReviews : left;
  const limited = state !== 'due' && cut > 0;
  const line = state === 'due' ? leftLine(queue) : null;
  const chips = !(limited && state === 'day');
  return (
    <>
      <h2 className={HEADING}>Revisão de hoje</h2>
      {state === 'due' && <Count newCount={queue.newCount} reviewCount={queue.reviewCount} />}
      {limited && (
        <>
          <p className={cn(SENTENCE, 'mt-3')}>Limite de hoje alcançado.</p>
          <p className="m-0 text-[13px] text-muted-foreground">
            {plural(cut, 'card fica', 'cards ficam')} para amanhã. Você pode mudar o limite em Ajustes.
          </p>
        </>
      )}
      {!limited && state === 'scope' && <p className={cn(SENTENCE, 'mt-3')}>{emptyScope(scope)}</p>}
      {!limited && state === 'day' && (
        <>
          <p className={cn(SENTENCE, 'mt-3')}>Nada para revisar agora.</p>
          {deck.next && (
            <p className="m-0 text-[13px] text-muted-foreground">
              Próxima revisão: {nextReviewWhen(deck.next)}, {cardsLabel(deck.next.count)}.
            </p>
          )}
        </>
      )}
      <div className="flex flex-col">
        {chips && (
          <ScopeChips
            texts={deck.texts}
            queueFor={queueFor}
            descriptions={DIALOG_DESCRIPTIONS}
            scope={scope}
            onChange={setScope}
          />
        )}
        {state === 'due' && (
          <Link to="/cards/revisar" search={scopeParams(scope)} className={cn(buttonVariants(), WIDE)}>
            Revisar {cardsLabel(total)}
          </Link>
        )}
        {limited && (
          <Link to="/ajustes" className={cn(buttonVariants({ variant: 'outline' }), WIDE)}>
            Abrir Ajustes
          </Link>
        )}
        {!limited && state === 'scope' && (
          <Button variant="outline" className={WIDE} onClick={() => setScope({ kind: 'all' })}>
            Ver todos os {cardsLabel(all.cards.length)}
          </Button>
        )}
        {/* No desktop a linha sobe para junto dos números (protótipo, "Início de Cards"). */}
        {line && (
          <p className="m-0 mt-2 text-center text-[12px] text-muted-foreground desk:-order-1 desk:text-left">{line}</p>
        )}
      </div>
    </>
  );
}

export function CardsPage() {
  const { queueFor, deck, pool, facts, today, isRefetchError, refetch } = useReviewDeck();
  const numbers = useLazyModule(importNumbers);
  const Numbers = numbers.module?.NumbersPanel;
  const hasCards = deck.totalCards > 0;
  // O "Tentar de novo" do pedaço some quando ele chega: o foco que era dele vai para a área dos números.
  const side = useRef<HTMLDivElement>(null);
  useFocusRescue(
    side,
    Numbers ? 'loaded' : null,
    () => side.current?.querySelector<HTMLElement>('section[aria-label="Números"]') ?? null,
  );
  // A sessão não está no menu, então o app não a adianta: sem os pedaços dela (o da falha também), abri-la sem rede
  // mostraria a falha geral em vez da dos cards.
  useEffect(() => preloadScreens(['/cards/revisar', '/cards/estudo-livre', '/cards/dificeis']), []);
  return (
    // Duas colunas só onde as duas cabem ao lado do menu; antes disso, os números vêm embaixo.
    <div className={cn('max-w-[520px]', hasCards && 'lg:max-w-[920px]')}>
      <h1 className="t-page mb-4 desk:mb-[18px]">Cards</h1>
      <WaitingNotice />
      {isRefetchError && (
        <div className="mb-3.5">
          <LoadFailure heading="Não foi possível carregar os cards." onRetry={() => refetch()} />
        </div>
      )}
      <div className={cn(hasCards && 'grid gap-3.5 lg:grid-cols-2 lg:items-start')}>
        <div className="min-w-0">
          <section id={REVIEW_ID} tabIndex={-1} className={PANEL} aria-label="Revisão de hoje">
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
              <TodayPanel deck={deck} queueFor={queueFor} loaded={!isRefetchError} />
            )}
          </section>
          {hasCards && <HardLine />}
          {deck.texts.length > 0 && <FreeSlot texts={deck.texts} className={cn(PANEL, 'mt-3.5')} />}
        </div>
        {hasCards && (
          <div ref={side} className="grid min-w-0 content-start gap-3.5">
            {Numbers ? (
              <Numbers
                pool={pool}
                facts={facts}
                today={today}
                texts={deck.texts}
                queueFor={queueFor}
                reviewId={REVIEW_ID}
              />
            ) : (
              numbers.failed && <NumbersError retrying={numbers.loading} onRetry={numbers.load} />
            )}
          </div>
        )}
      </div>
      {/* Depois de tudo, como na sessão: chega 2 s depois de a tela abrir e não pode empurrar os botões. */}
      <AnswersStorageNotice className="mt-3.5" />
    </div>
  );
}
