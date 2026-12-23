import { Link, useRouter } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatClock } from '@/domain/repeat';
import { formatInterval, REVIEW_RATINGS } from '@/domain/review-schedule';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { LoadFailure } from '@/shared/components/load-failure';
import { ProgressBar } from '@/shared/components/progress-bar';
import { RetryNotice } from '@/shared/components/retry-notice';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { cn } from '@/shared/lib/utils';
import { useReviewQueueState } from '@/shared/review/review-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { ReviewCard } from './review-card';
import { RATING_LABEL, ReviewEnd } from './review-end';
import { useReviewDeck } from './use-review-deck';
import { useReviewSession } from './use-review-session';
import { WaitingNotice } from './waiting-notice';

function LeaveLink() {
  return (
    <Link to="/cards" aria-label="Sair da sessão" className={buttonVariants({ variant: 'ghost', size: 'icon' })}>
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
  const { queue, deck } = useReviewDeck();
  const { pending } = useReviewQueueState();
  const [initial] = useState(() => queue.cards);
  const session = useReviewSession(initial);
  const { card, preview, answers } = session;
  const elapsed = useElapsed(session.startedAt, card !== undefined);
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
        <h1 className="t-page">Nada para revisar agora.</h1>
        <Link to="/cards" className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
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
          <ReviewCard key={session.turn} card={card} turn={session.turn} revealed={preview !== null} />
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
  const router = useRouter();
  return (
    <FocusFrame>
      <LeaveLink />
      <LoadFailure heading="Não foi possível carregar os cards." onRetry={() => void router.invalidate()}>
        <h1 className="t-page">Cards</h1>
      </LoadFailure>
    </FocusFrame>
  );
}
