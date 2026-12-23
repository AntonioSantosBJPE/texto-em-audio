import { Link, useSearch } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatClock } from '@/domain/repeat';
import { formatInterval, REVIEW_RATINGS } from '@/domain/review-schedule';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { ProgressBar } from '@/shared/components/progress-bar';
import { RetryNotice } from '@/shared/components/retry-notice';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { cn } from '@/shared/lib/utils';
import { useReviewQueueState } from '@/shared/review/review-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { CardsFailure } from './cards-states';
import { ReviewCard } from './review-card';
import { RATING_LABEL, ReviewEnd } from './review-end';
import { useReviewDeck } from './use-review-deck';
import { useReviewSession } from './use-review-session';
import { useScope } from './use-scope';
import { WaitingNotice } from './waiting-notice';

// Sair volta ao escopo de onde a sessão veio.
function useLeaveSearch() {
  return scopeParams(parseScope(useSearch({ strict: false }) as Record<string, unknown>));
}

function LeaveLink() {
  const search = useLeaveSearch();
  return (
    <Link
      to="/cards"
      search={search}
      aria-label="Sair da sessão"
      className={buttonVariants({ variant: 'ghost', size: 'icon' })}
    >
      <ChevronLeft aria-hidden="true" />
    </Link>
  );
}

// O relógio da sessão; para quando ela acaba.
function useElapsed(startedAt: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, now - startedAt);
}

function Session() {
  const { queueFor, deck, isRefetchError } = useReviewDeck();
  const { pending } = useReviewQueueState();
  const { textIds } = useScope('/cards/revisar', deck.texts, !isRefetchError);
  // A sessão é uma foto da entrada: escopo ou limite que mudem depois não a alteram.
  const [initial] = useState(() => queueFor(textIds).cards);
  const leave = useLeaveSearch();
  const session = useReviewSession(initial);
  const { card, preview, answers } = session;
  const elapsed = useElapsed(session.startedAt, card !== undefined);
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => emptyHeading.current?.focus(), []);
  const reveal = () => void session.reveal();
  useFocusKeys({
    Space: reveal,
    '1': () => session.rate(1),
    '2': () => session.rate(2),
    '3': () => session.rate(3),
    '4': () => session.rate(4),
  });
  if (initial.length === 0)
    return (
      <>
        <h1
          ref={emptyHeading}
          tabIndex={-1}
          className="m-0 font-read text-[22px] leading-[1.35] font-medium outline-none"
        >
          Nada para revisar agora.
        </h1>
        <Link to="/cards" search={leave} className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
          Voltar para Cards
        </Link>
      </>
    );
  const done = answers.length;
  const total = done + session.left;
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <LeaveLink />
        <ProgressBar value={done} max={total} aria-label="Progresso da sessão" className="flex-1" />
        <span className="font-mono text-[12px] text-muted-foreground">
          {Math.min(done + 1, total)}/{total} · {formatClock(elapsed)}
        </span>
      </div>
      <WaitingNotice />
      {card ? (
        <>
          <h1 className="sr-only">Revisão de hoje</h1>
          <ReviewCard
            key={session.turn}
            card={card}
            turn={session.turn}
            position={`card ${done + 1} de ${total}`}
            revealed={preview !== null}
          />
          {session.saveFailed && (
            <RetryNotice role="alert" className="mt-3">
              <span>Não foi possível guardar a resposta. Escolha a nota de novo.</span>
            </RetryNotice>
          )}
          {preview ? (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {REVIEW_RATINGS.map((rating) => (
                <Button
                  key={rating}
                  variant={rating === 3 ? 'default' : 'outline'}
                  className={cn('h-auto min-h-12 flex-col gap-0.5 px-1 py-2', rating === 1 && 'text-destructive')}
                  onClick={() => session.rate(rating)}
                >
                  <small className="font-mono text-[11px]">{formatInterval(preview[rating])}</small>
                  {RATING_LABEL[rating]}
                </Button>
              ))}
            </div>
          ) : (
            <Button className="mt-3 min-h-11 w-full" onClick={reveal}>
              Mostrar resposta
            </Button>
          )}
          <p className="mt-3 hidden justify-center gap-4 text-[12px] text-muted-foreground desk:flex">
            <span>
              <Kbd>espaço</Kbd> {preview ? '—' : 'revelar'}
            </span>
            <span>
              <Kbd>1–4</Kbd> responder
            </span>
            <span>
              <Kbd>P</Kbd> ouvir de novo
            </span>
          </p>
        </>
      ) : (
        // Só com as respostas entregues o "próxima revisão" do servidor conta as de agora.
        <ReviewEnd answers={answers} elapsedMs={elapsed} next={pending === 0 ? deck.next : null} />
      )}
    </>
  );
}

export function ReviewPage() {
  return (
    <FocusFrame>
      {/* Antes da sessão: o efeito dele pausa o que tocava antes de o card pôr o trecho dele. */}
      <ScreenAudio />
      <Session />
    </FocusFrame>
  );
}

export function ReviewError() {
  return (
    <FocusFrame>
      <LeaveLink />
      <h1 className="sr-only">Revisão de hoje</h1>
      <CardsFailure />
    </FocusFrame>
  );
}
