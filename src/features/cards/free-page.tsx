import { useSuspenseQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { Info, Shuffle } from 'lucide-react';
import { useState } from 'react';
import { type DeckCard, type FreeRating, mix } from '@/domain/review-queue';
import { parseScope } from '@/domain/review-scope';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { newId } from '@/shared/lib/id';
import { getFreeReviewQueue } from '@/shared/review/free-review-queue';
import { CardSession, EmptySession, type Grade, SessionError } from './card-session';
import { type HeldSession, useAccountId, useHeldSession } from './held-session';
import { freeDeckQueryOptions } from './queries';
import { ReviewEnd } from './review-end';
import { type CardRules, useCardRun } from './use-card-run';

const TITLE = 'Estudo livre';
const MENU = {};

// Guarda só o instante da revelação: nada é agendado (spec 2.1c, D6). O errado volta ao fim (D4).
const RULES: CardRules<string, FreeRating> = {
  reveal: () => new Date().toISOString(),
  answer: (card, reviewedAt, rating) => {
    const { cardId, textId, kind } = card;
    const answered = { id: newId(), cardId, textId, kind, rating, reviewedAt };
    if (!getFreeReviewQueue()?.put(answered)) return { stored: false };
    return {
      stored: true,
      again: rating === 1 ? card : null,
      undo: () =>
        getFreeReviewQueue()?.put({
          ...answered,
          id: newId(),
          undo: answered.id,
          undoneAt: new Date().toISOString(),
        }) ?? false,
    };
  },
};

const key = (text: string) => <small className="hidden font-mono text-[11px] desk:block">{text}</small>;
const GRADES: readonly Grade<string, FreeRating>[] = [
  { rating: 1, label: 'Errei', detail: () => key('1'), tone: 'again' },
  { rating: 3, label: 'Acertei', detail: () => key('2'), tone: 'good' },
];

function Run({ initial, held }: { initial: DeckCard[]; held: HeldSession<string, FreeRating> | null }) {
  const userId = useAccountId();
  const run = useCardRun(initial, RULES, { kind: 'free', userId, dayEndMs: null, next: null }, held);
  const count = (rating: FreeRating) => run.answers.filter((answer) => answer.rating === rating).length;
  return (
    <CardSession
      run={run}
      leave={MENU}
      title={TITLE}
      banner={
        <p className="m-0 mb-3 flex items-center justify-center gap-1.5 font-mono text-[11.5px] font-medium text-muted-foreground">
          <Shuffle aria-hidden="true" className="size-3.5" />
          embaralhado · não altera o agendamento
        </p>
      }
      badge={() => null}
      grades={GRADES}
      end={(elapsedMs) => (
        <ReviewEnd
          title="Estudo livre concluído"
          answers={run.answers}
          elapsedMs={elapsedMs}
          segments={[
            { label: 'errei', count: count(1), color: 'bg-destructive' },
            { label: 'acertei', count: count(3), color: 'bg-[var(--phase-dominar)]' },
          ]}
          note={
            <>
              <Info aria-hidden="true" className="size-4 shrink-0" />
              <span>
                Estudo livre: <b className="text-foreground">agendamento não mudou</b>. Contou só no histórico.
              </span>
            </>
          }
        />
      )}
    />
  );
}

const NOTHING = 'Nada para estudar nestes textos.';

// Voltando do texto, a sessão continua com a mesma ordem, sem ler os cards de novo.
function Session() {
  const held = useHeldSession<string, FreeRating>('free');
  if (held === null) return <FreshSession />;
  const { remaining, answers } = held.run;
  if (remaining.length === 0 && answers.length === 0) return <EmptySession message={NOTHING} leave={MENU} />;
  return <Run initial={remaining} held={held} />;
}

function FreshSession() {
  const scope = parseScope(useSearch({ strict: false }) as Record<string, unknown>);
  const { data } = useSuspenseQuery(freeDeckQueryOptions(scope.kind === 'texts' ? scope.numbers : []));
  // A sessão é uma foto da entrada, embaralhada uma vez.
  const [initial] = useState(() => mix(data.cards));
  if (initial.length === 0) return <EmptySession message={NOTHING} leave={MENU} />;
  return <Run initial={initial} held={null} />;
}

export function FreePage() {
  return (
    <FocusFrame>
      <ScreenAudio />
      <Session />
    </FocusFrame>
  );
}

export function FreeError() {
  return <SessionError title={TITLE} leave={MENU} />;
}
