import { afterEach, describe, expect, it, vi } from 'vitest';
import { rememberRemovedSentence } from '@/shared/cards/removed-sentences';
import { deckCard } from './cards-test-utils';
import {
  dropHeldSession,
  type HeldSession,
  holdSession,
  keepHeld,
  matchingSession,
  resumeSession,
} from './held-session';

const [first, second, third] = [deckCard(), deckCard(), deckCard()];
const DAY_END = Date.parse('2026-12-24T03:00:00.000Z');

const session = (overrides: Partial<HeldSession> = {}): HeldSession => ({
  kind: 'review',
  userId: 'ana',
  entry: 'e1',
  dayEndMs: DAY_END,
  next: null,
  run: {
    remaining: [first, second],
    answers: [{ cardId: third.cardId, rating: 4 }],
    revealed: 'agora',
    step: { remaining: [third, first, second], answers: [], rating: 4, undo: () => true },
    turn: 2,
    startedAt: 1,
  },
  ...overrides,
});
const wanted = { kind: 'review', userId: 'ana', entry: 'e1' } as const;
const at = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
const hold = (overrides?: Partial<HeldSession>) => {
  at('2026-12-23T12:00:00.000Z');
  holdSession(session(overrides));
};

afterEach(() => {
  dropHeldSession();
  vi.useRealTimers();
});

describe('4.5 C-11: a sessão guardada', () => {
  it('só volta na mesma entrada, na mesma conta e no mesmo tipo de sessão', () => {
    hold();
    expect(matchingSession(wanted)).not.toBeNull();
    expect(matchingSession({ ...wanted, entry: 'e2' })).toBeNull();
    expect(matchingSession({ ...wanted, entry: undefined })).toBeNull();
    expect(matchingSession({ ...wanted, userId: 'bia' })).toBeNull();
    expect(matchingSession({ ...wanted, kind: 'free' })).toBeNull();
  });

  it('a da revisão vence na virada do dia; a do estudo livre não', () => {
    hold();
    vi.setSystemTime(DAY_END - 1);
    expect(matchingSession(wanted)).not.toBeNull();
    vi.setSystemTime(DAY_END);
    expect(matchingSession(wanted)).toBeNull();
    hold({ kind: 'free', dayEndMs: null });
    vi.setSystemTime(DAY_END + 1);
    expect(matchingSession({ ...wanted, kind: 'free' })).not.toBeNull();
  });

  it('outra entrada nos cards joga a guardada fora; a pré-carga não', () => {
    hold();
    expect(keepHeld('review', 'ana', { preload: true })).toBe(false);
    expect(keepHeld('review', 'ana', { entry: 'e1', preload: false })).toBe(true);
    expect(keepHeld('review', 'ana', { entry: 'e2', preload: false })).toBe(false);
    expect(matchingSession(wanted)).toBeNull();
  });

  it('sai o card da frase tirada, e repetir a volta dá o mesmo', () => {
    hold();
    rememberRemovedSentence(second.sentenceId);
    const back = resumeSession(wanted);
    expect(back?.run.remaining).toEqual([first]);
    expect(back?.run.revealed).toBe('agora');
    expect(back?.run.step?.remaining).toEqual([third, first]);
    expect(resumeSession(wanted)?.run).toEqual(back?.run);
  });

  it('tirada a frase do card da tela, o seguinte volta sem revelar; tirada a do desfazer, sai o passo', () => {
    hold();
    rememberRemovedSentence(first.sentenceId);
    rememberRemovedSentence(third.sentenceId);
    const back = resumeSession(wanted);
    expect(back?.run).toMatchObject({ remaining: [second], revealed: null, step: null });
  });

  it('o que foi tirado antes de sair não mexe na sessão guardada depois', () => {
    rememberRemovedSentence(first.sentenceId);
    hold();
    expect(resumeSession(wanted)?.run.remaining).toEqual([first, second]);
  });
});
