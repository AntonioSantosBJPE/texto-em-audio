import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { ChevronLeft, Undo2 } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { formatClock } from '@/domain/repeat';
import type { DeckCard } from '@/domain/review-queue';
import type { ReviewRating } from '@/domain/review-schedule';
import type { ScopeParams } from '@/domain/review-scope';
import { ConsultFailure } from '@/shared/components/consult-failure';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { ProgressBar } from '@/shared/components/progress-bar';
import { RetryNotice } from '@/shared/components/retry-notice';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { CardsFailure } from './cards-states';
import { ReviewCard } from './review-card';
import { loadUnravel } from './unravel-chunk';
import type { useCardRun } from './use-card-run';
import { AnswersStorageNotice, WaitingNotice } from './waiting-notice';

// Uma nota; a posição na lista é a tecla que a dá.
export type Grade<R, N extends ReviewRating> = {
  rating: N;
  label: string;
  detail: (revealed: R) => ReactNode;
  tone: 'again' | 'good' | 'plain';
};

function LeaveLink({ search }: { search: ScopeParams }) {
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

// O desfazer da última resposta (spec 4.5); `undoable` é o nome da nota dada.
function Undo({ undoable, failed, onUndo }: { undoable: string | undefined; failed: boolean; onUndo: () => void }) {
  if (undoable === undefined) return null;
  return (
    <>
      <Button variant="ghost" className="mt-3 min-h-11 w-full gap-2 text-muted-foreground" onClick={onUndo}>
        <Undo2 aria-hidden="true" />
        Desfazer “{undoable}”
      </Button>
      {failed && (
        <RetryNotice role="alert" className="mt-3">
          <span>Não foi possível desfazer. Tente de novo.</span>
        </RetryNotice>
      )}
    </>
  );
}

// Sessão que abre sem card nenhum.
export function EmptySession({ message, leave }: { message: string; leave: ScopeParams }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="m-0 font-read text-[22px] leading-[1.35] font-medium outline-none">
        {message}
      </h1>
      <Link to="/cards" search={leave} className={cn(buttonVariants(), 'mt-3 min-h-11 w-full')}>
        Voltar para Cards
      </Link>
    </>
  );
}

export function SessionError({ title, leave }: { title: string; leave: ScopeParams }) {
  return (
    <FocusFrame>
      <LeaveLink search={leave} />
      <h1 className="sr-only">{title}</h1>
      <CardsFailure />
    </FocusFrame>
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

// Abrir a frase do card no texto (spec 4.5): o Desvendar em consulta, na mesma aba.
function useOpenInText<R, N extends ReviewRating>(run: ReturnType<typeof useCardRun<R, N>>) {
  const router = useRouter();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  const { card, turn } = run;
  const latest = useRef(turn);
  useEffect(() => {
    latest.current = turn;
  });
  const studying = card !== undefined;
  // O código vem já na abertura, porque a rede pode cair antes do toque: o do Desvendar, para ir, e o desta tela inteira,
  // para voltar sem esperar a conferência da sessão.
  useEffect(() => {
    if (!studying) return;
    void loadUnravel(router);
    preloadScreens([router.state.location.pathname]);
  }, [studying, router]);
  // Depois do toque que navega, do "Sair" ou do voltar, a sessão ainda está montada, mas o histórico já saiu dela. Um
  // segundo toque guardaria a entrada errada e empilharia outra; o pedaço que chega tarde levaria para longe.
  const here = () => router.history.location;
  const open = async () => {
    if (!card || asked.current || !here().pathname.startsWith('/cards/')) return;
    const from = here().state.__TSR_key;
    asked.current = true;
    const loaded = await loadUnravel(router);
    asked.current = false;
    // Respondeu ou saiu enquanto carregava: o toque não vale mais.
    if (latest.current !== turn || here().state.__TSR_key !== from) return;
    setFailed(!loaded);
    if (!loaded) return;
    run.keepEntry();
    await navigate({
      to: '/textos/$textId/desvendar',
      params: { textId: card.textId },
      search: { variante: card.variantId },
      state: { cardsOrigin: { kind: run.kind, sentenceId: card.sentenceId } },
    });
  };
  return { failed, open, dismiss: () => setFailed(false) };
}

// A sessão de cards na tela: o que muda entre a revisão e o estudo livre vem por propriedade.
export function CardSession<R, N extends ReviewRating>({
  run,
  leave,
  title,
  banner,
  badge,
  grades,
  end,
}: {
  run: ReturnType<typeof useCardRun<R, N>>;
  leave: ScopeParams;
  // O título que só o leitor de tela ouve.
  title: string;
  banner?: ReactNode;
  badge: (card: DeckCard) => ReactNode;
  grades: readonly Grade<R, N>[];
  end: (elapsedMs: number) => ReactNode;
}) {
  const { card, revealed, answers } = run;
  const elapsed = useElapsed(run.startedAt, card !== undefined);
  const text = useOpenInText(run);
  const reveal = () => void run.reveal();
  const undo = () => void run.undo();
  const undoable = grades.find((grade) => grade.rating === run.undoable);
  // No fim não há o que revelar nem responder: o espaço volta a acionar o botão focado.
  useFocusKeys({
    ...(card &&
      !text.failed && {
        Space: reveal,
        ...Object.fromEntries(grades.map((grade, at) => [String(at + 1), () => run.rate(grade.rating)])),
      }),
    ...(!text.failed && { z: undo }),
  });
  const done = answers.length;
  const total = done + run.left;
  // A sessão fica montada por baixo do erro: voltar mostra o mesmo card, revelado.
  if (text.failed) return <ConsultFailure kind={run.kind} onRetry={text.open} onBack={text.dismiss} />;
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <LeaveLink search={leave} />
        <ProgressBar value={done} max={total} aria-label="Progresso da sessão" className="flex-1" />
        <span className="font-mono text-[12px] text-muted-foreground">
          {Math.min(done + 1, total)}/{total} · {formatClock(elapsed)}
        </span>
      </div>
      {/* Montada desde o começo: região criada junto com o texto não é anunciada. */}
      <p role="status" className="sr-only">
        {run.undone ? 'Resposta desfeita.' : ''}
      </p>
      {card ? (
        <>
          <h1 className="sr-only">{title}</h1>
          {banner}
          <ReviewCard
            key={run.turn}
            card={card}
            turn={run.turn}
            position={`card ${done + 1} de ${total}`}
            revealed={revealed !== null}
            badge={badge(card)}
            onOpen={() => void text.open()}
          />
          {run.saveFailed && (
            <RetryNotice role="alert" className="mt-3">
              <span>Não foi possível guardar a resposta. Escolha a nota de novo.</span>
            </RetryNotice>
          )}
          {revealed !== null ? (
            <div className={cn('mt-3 grid gap-2', grades.length === 2 ? 'grid-cols-2' : 'grid-cols-4')}>
              {grades.map((grade) => (
                <Button
                  key={grade.rating}
                  variant={grade.tone === 'good' ? 'default' : 'outline'}
                  className={cn(
                    'h-auto min-h-12 flex-col gap-0.5 px-1 py-2',
                    grade.tone === 'again' && 'text-destructive',
                  )}
                  onClick={() => run.rate(grade.rating)}
                >
                  {grade.detail(revealed)}
                  {grade.label}
                </Button>
              ))}
            </div>
          ) : (
            <Button className="mt-3 min-h-11 w-full" onClick={reveal}>
              Mostrar resposta
            </Button>
          )}
          <Undo undoable={undoable?.label} failed={run.undoFailed} onUndo={undo} />
          <p className="mt-3 hidden justify-center gap-4 text-[12px] text-muted-foreground desk:flex">
            <span>
              <Kbd>espaço</Kbd> {revealed !== null ? '—' : 'revelar'}
            </span>
            <span>
              <Kbd>1–{grades.length}</Kbd> responder
            </span>
            <span>
              <Kbd>P</Kbd> ouvir de novo
            </span>
            {undoable && (
              <span>
                <Kbd>Z</Kbd> desfazer
              </span>
            )}
          </p>
        </>
      ) : (
        <>
          {end(elapsed)}
          <Undo undoable={undoable?.label} failed={run.undoFailed} onUndo={undo} />
        </>
      )}
      <WaitingNotice className="mt-3" />
      {/* Depois de tudo: ao aparecer ou sumir, o card e as notas não saem do lugar. */}
      <AnswersStorageNotice className="mt-3" />
    </>
  );
}
