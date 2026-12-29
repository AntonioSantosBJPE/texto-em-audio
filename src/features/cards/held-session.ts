// A sessão de cards que espera enquanto a frase está aberta no texto (spec 4.5, D8). Só memória: recarregar começa outra.
import type { QueryClient } from '@tanstack/react-query';
import { useRouteContext, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { DeckCard, NextReview } from '@/domain/review-queue';
import { takeRemovedSentences } from '@/shared/cards/removed-sentences';
import type { CardsOrigin } from '@/shared/lib/history-state';
import type { Answer } from './use-card-run';

// A última resposta, com o que a sessão era antes dela (D2: um passo só).
export type Step<N> = { remaining: DeckCard[]; answers: Answer[]; rating: N; undo: () => boolean };

export type RunSnapshot<R, N> = {
  remaining: DeckCard[];
  answers: Answer[];
  // O que se fixou ao revelar (o horário e os intervalos).
  revealed: R | null;
  step: Step<N> | null;
  turn: number;
  startedAt: number;
};

// A lista das frases difíceis não é sessão: não tem o que guardar aqui.
export type SessionKind = Exclude<CardsOrigin['kind'], 'hard'>;

export type SessionInfo = {
  kind: SessionKind;
  userId: string;
  // Fim do dia da revisão: depois dele a fila é outra. `null` no estudo livre.
  dayEndMs: number | null;
  next: NextReview | null;
};

export type HeldSession<R = unknown, N = number> = SessionInfo & {
  // A chave da entrada do histórico: só o "voltar" para ela restaura. Menu, "Sair" e outra sessão criam outra.
  entry: string;
  run: RunSnapshot<R, N>;
};

let held: HeldSession | null = null;

export function holdSession(session: HeldSession): void {
  // O que foi tirado antes de sair já não está na sessão.
  takeRemovedSentences();
  held = session;
}

export function dropHeldSession(): void {
  held = null;
}

type Wanted = { kind: SessionKind; userId: string; entry: string | undefined };

export function matchingSession({ kind, userId, entry }: Wanted): HeldSession | null {
  if (held === null || held.kind !== kind || held.userId !== userId || held.entry !== entry) return null;
  return held.dayEndMs !== null && Date.now() >= held.dayEndMs ? null : held;
}

// Sem card e sem resposta: tudo o que a sessão tinha saiu na consulta.
export const nothingLeft = ({ run }: { run: { remaining: unknown[]; answers: unknown[] } }): boolean =>
  run.remaining.length === 0 && run.answers.length === 0;

// Os cards das frases tiradas durante a consulta saem, e com eles o desfazer, se a resposta era de um deles.
function withoutRemoved<R, N>(run: RunSnapshot<R, N>, gone: ReadonlySet<string>): RunSnapshot<R, N> {
  if (gone.size === 0) return run;
  const stays = (card: DeckCard | undefined) => card !== undefined && !gone.has(card.sentenceId);
  const { step } = run;
  return {
    ...run,
    remaining: run.remaining.filter(stays),
    revealed: stays(run.remaining[0]) ? run.revealed : null,
    step: step && stays(step.remaining[0]) ? { ...step, remaining: step.remaining.filter(stays) } : null,
  };
}

type CardsEntry = { entry?: string | undefined; preload: boolean };

// O que os loaders dos cards usam do contexto da rota. Eles o passam inteiro: o código da rota vai no pacote de entrada.
export type CardsLoad = {
  context: { queryClient: QueryClient; user: { id: string } };
  // Sem ela (a tela dos Cards) nunca há sessão a continuar.
  location?: { state: { __TSR_key?: string | undefined } };
  preload: boolean;
};

// Do loader: há sessão a continuar? Qualquer outra entrada nos cards joga a guardada fora, menos a pré-carga, que não entra
// em tela nenhuma.
export function keepHeld(kind: SessionKind, userId: string, { entry, preload }: CardsEntry): boolean {
  if (matchingSession({ kind, userId, entry })) return true;
  if (!preload) dropHeldSession();
  return false;
}

// Chamado pela tela ao montar. Repetir dá o mesmo resultado: o que foi tirado já saiu da sessão guardada.
export function resumeSession<R, N>(wanted: Wanted): HeldSession<R, N> | null {
  const session = matchingSession(wanted);
  if (session === null) return null;
  held = { ...session, run: withoutRemoved(session.run, takeRemovedSentences()) };
  return held as HeldSession<R, N>;
}

export function useAccountId(): string {
  return (useRouteContext({ strict: false }) as { user: { id: string } }).user.id;
}

// A sessão a restaurar nesta entrada, se houver; de um jeito ou de outro, nada fica guardado depois de a tela abrir.
export function useHeldSession<R, N>(kind: SessionKind): HeldSession<R, N> | null {
  const router = useRouter();
  const userId = useAccountId();
  const [session] = useState(() => resumeSession<R, N>({ kind, userId, entry: router.state.location.state.__TSR_key }));
  useEffect(() => dropHeldSession(), []);
  return session;
}
