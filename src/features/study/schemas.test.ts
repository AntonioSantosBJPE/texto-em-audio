import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { changePhaseInput, recordStudySessionInput } from './schemas';

const base = () => ({
  id: newId(),
  userId: newId(),
  textId: newId(),
  variantId: newId(),
  mode: 'practice',
  startedAt: '2026-12-14T11:58:00.000Z',
  endedAt: '2026-12-14T11:59:00.000Z',
  activeSeconds: 60,
});

describe('C-02: entrada da batida da sessão de estudo', () => {
  it('aceita a batida coerente e converte os horários', () => {
    const parsed = recordStudySessionInput.parse(base());
    expect(parsed.startedAt).toEqual(new Date('2026-12-14T11:58:00.000Z'));
    expect(parsed.endedAt).toEqual(new Date('2026-12-14T11:59:00.000Z'));
  });

  it('recusa mais segundos ativos do que cabe entre o início e o fim', () => {
    expect(recordStudySessionInput.safeParse({ ...base(), activeSeconds: 62 }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), activeSeconds: 61 }).success).toBe(true);
  });

  it('recusa fim antes do início, modo desconhecido, segundos negativos ou fracionados e campo extra', () => {
    expect(
      recordStudySessionInput.safeParse({ ...base(), startedAt: '2026-12-14T12:00:00.000Z', activeSeconds: 0 }).success,
    ).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), mode: 'playlist' }).success).toBe(true);
    expect(recordStudySessionInput.safeParse({ ...base(), mode: 'outro' }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), mode: 'dominate' }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), activeSeconds: -1 }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), activeSeconds: 10.5 }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), extra: 1 }).success).toBe(false);
  });

  it('a sessão de cards vem sem texto e sem variante; as outras, com os dois', () => {
    const cards = { ...base(), mode: 'cards', textId: null, variantId: null };
    expect(recordStudySessionInput.safeParse(cards).success).toBe(true);
    expect(recordStudySessionInput.safeParse({ ...cards, textId: newId() }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...cards, variantId: newId() }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...base(), textId: null }).success).toBe(false);
    expect(recordStudySessionInput.safeParse({ ...cards, activeSeconds: 62 }).success).toBe(false);
  });

  it('recusa ID que não é UUID v7', () => {
    expect(recordStudySessionInput.safeParse({ ...base(), id: crypto.randomUUID() }).success).toBe(false);
  });
});

describe('4.2, C-10: entrada da mudança de fase de "Novo" para "Praticando"', () => {
  const through = () => ({
    id: newId(),
    textId: newId(),
    fromPhase: 'new',
    toPhase: 'practicing',
    selfAssessment: 80,
    changedAt: '2026-12-14T12:00:00.000Z',
    unraveling: { id: newId() },
  });

  it('só vale com os dois IDs e a avaliação', () => {
    expect(changePhaseInput.safeParse(through()).success).toBe(true);
    expect(changePhaseInput.safeParse({ ...through(), unraveling: undefined }).success).toBe(false);
    expect(changePhaseInput.safeParse({ ...through(), selfAssessment: null }).success).toBe(false);
  });

  it('o ID da primeira passagem não entra em nenhuma outra mudança', () => {
    const from = { ...through(), fromPhase: 'unraveling' };
    expect(changePhaseInput.safeParse(from).success).toBe(false);
    expect(changePhaseInput.safeParse({ ...from, unraveling: undefined }).success).toBe(true);
    expect(changePhaseInput.safeParse({ ...through(), toPhase: 'mastering' }).success).toBe(false);
  });
});
