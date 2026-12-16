import { describe, expect, it } from 'vitest';
import {
  assessmentQuestion,
  formatHistoryDate,
  historyEntries,
  isValidPhaseChange,
  nextPhase,
  otherModes,
  type PhaseChangeLike,
  primaryActionLabel,
  primaryMode,
  type SelfAssessment,
} from './phase';
import { PHASES, type Phase } from './texts';

const ASSESSMENTS: (SelfAssessment | null)[] = [null, 60, 80, 95];

describe('C-01: transições de fase', () => {
  it('as 25 combinações de origem e destino com cada avaliação seguem a regra', () => {
    for (const from of PHASES) {
      for (const to of PHASES) {
        for (const assessment of ASSESSMENTS) {
          const expected =
            from !== to &&
            to !== 'new' &&
            (from === 'new' ? to === 'unraveling' && assessment === null : assessment !== null);
          expect(isValidPhaseChange(from, to, assessment), `${from} → ${to} com ${assessment}`).toBe(expected);
        }
      }
    }
  });

  it('casos nomeados: sair de Novo, voltar e voltar a Novo', () => {
    expect(isValidPhaseChange('new', 'unraveling', null)).toBe(true);
    expect(isValidPhaseChange('new', 'unraveling', 60)).toBe(false);
    expect(isValidPhaseChange('new', 'practicing', 80)).toBe(false);
    expect(isValidPhaseChange('mastering', 'practicing', 60)).toBe(true);
    expect(isValidPhaseChange('mastering', 'practicing', null)).toBe(false);
    expect(isValidPhaseChange('done', 'unraveling', 95)).toBe(true);
    expect(isValidPhaseChange('practicing', 'new', 80)).toBe(false);
    expect(isValidPhaseChange('practicing', 'practicing', 80)).toBe(false);
  });

  it('a próxima fase segue a ordem e Concluído não tem próxima', () => {
    expect(PHASES.map((phase) => nextPhase(phase))).toEqual(['unraveling', 'practicing', 'mastering', 'done', null]);
  });
});

describe('C-01: pergunta, modo e ação por fase', () => {
  it('a pergunta vem da fase de origem', () => {
    expect(assessmentQuestion('new')).toBeNull();
    expect(assessmentQuestion('unraveling')).toBe('Quanto você entende lendo?');
    expect(assessmentQuestion('practicing')).toBe('Quanto você entende lendo e ouvindo?');
    expect(assessmentQuestion('mastering')).toBe('Quanto você entende só ouvindo?');
    expect(assessmentQuestion('done')).toBe('Quanto você entende só ouvindo?');
  });

  it('modo principal, os outros dois na ordem Desvendar, Praticar, Dominar, e a ação', () => {
    const table: Record<Phase, [string, string[], string]> = {
      new: ['unravel', ['practice', 'dominate'], 'Começar a desvendar'],
      unraveling: ['unravel', ['practice', 'dominate'], 'Continuar desvendando'],
      practicing: ['practice', ['unravel', 'dominate'], 'Continuar praticando'],
      mastering: ['dominate', ['unravel', 'practice'], 'Continuar dominando'],
      done: ['dominate', ['unravel', 'practice'], 'Ouvir no Dominar'],
    };
    for (const phase of PHASES) {
      const [mode, others, label] = table[phase];
      expect(primaryMode(phase), phase).toBe(mode);
      expect(otherModes(phase), phase).toEqual(others);
      expect(primaryActionLabel(phase), phase).toBe(label);
    }
  });
});

function change(id: string, fromPhase: Phase, toPhase: Phase, selfAssessment: SelfAssessment | null): PhaseChangeLike {
  return { id, fromPhase, toPhase, selfAssessment, changedAt: `2026-12-0${id}T10:00:00.000Z` };
}

describe('C-01: histórico', () => {
  it('sem mudanças só há "Cadastrado"', () => {
    expect(historyEntries([], '2026-12-01T09:00:00.000Z')).toEqual([
      { key: 'created', kind: 'created', phase: null, assessment: null, at: '2026-12-01T09:00:00.000Z' },
    ]);
  });

  it('distingue iniciado, avanço e volta, mantém a ordem e fecha com Cadastrado', () => {
    const entries = historyEntries(
      [
        change('5', 'mastering', 'done', 95),
        change('4', 'mastering', 'practicing', 60),
        change('3', 'practicing', 'mastering', 80),
        change('2', 'unraveling', 'practicing', 60),
        change('1', 'new', 'unraveling', null),
      ],
      '2026-12-01T09:00:00.000Z',
    );
    expect(entries.map((entry) => [entry.kind, entry.phase, entry.assessment])).toEqual([
      ['moved', 'done', 95],
      ['back', 'practicing', 60],
      ['moved', 'mastering', 80],
      ['moved', 'practicing', 60],
      ['started', 'unraveling', null],
      ['created', null, null],
    ]);
    expect(entries.map((entry) => entry.key)).toEqual(['5', '4', '3', '2', '1', 'created']);
    expect(entries[0]?.at).toBe('2026-12-05T10:00:00.000Z');
  });

  it('voltar de Concluído também é "voltou"', () => {
    expect(historyEntries([change('2', 'done', 'unraveling', 60)], 'x')[0]?.kind).toBe('back');
  });
});

describe('histórico: data', () => {
  it('dia e mês abreviado, sem ano no ano atual e com ano nos outros', () => {
    expect(formatHistoryDate('2026-12-05T15:00:00.000Z', '2026-12-15T12:00:00.000Z', 'America/Recife')).toBe('05 dez');
    expect(formatHistoryDate('2025-03-01T15:00:00.000Z', '2026-12-15T12:00:00.000Z', 'America/Recife')).toBe(
      '01 mar 2025',
    );
  });

  it('usa o dia do fuso do app, não o do UTC', () => {
    // 01:00 UTC de 6 dez ainda é 5 dez à noite em Recife (UTC-3).
    expect(formatHistoryDate('2026-12-06T01:00:00.000Z', '2026-12-15T12:00:00.000Z', 'America/Recife')).toBe('05 dez');
    // 02:00 UTC de 1 jan de 2027 ainda é 31 dez de 2026 em Recife: sem ano em 2026.
    expect(formatHistoryDate('2027-01-01T02:00:00.000Z', '2026-12-15T12:00:00.000Z', 'America/Recife')).toBe('31 dez');
  });

  it('C-06: o mesmo instante cai em dias diferentes conforme o fuso salvo', () => {
    const at = '2026-12-06T02:30:00.000Z';
    const now = '2026-12-15T12:00:00.000Z';
    expect(formatHistoryDate(at, now, 'America/Noronha')).toBe('06 dez');
    expect(formatHistoryDate(at, now, 'America/Recife')).toBe('05 dez');
    expect(formatHistoryDate(at, now, 'America/Rio_Branco')).toBe('05 dez');
  });

  it('C-06: o ano também é o do fuso: virada do ano em Fernando de Noronha e em Rio Branco', () => {
    const at = '2027-01-01T02:30:00.000Z';
    // 23:30 de 31 dez em Recife (e 21:30 em Rio Branco) ainda é 2026; em Noronha (UTC-2) já é 2027.
    expect(formatHistoryDate(at, '2027-01-10T12:00:00.000Z', 'America/Noronha')).toBe('01 jan');
    expect(formatHistoryDate(at, '2027-01-10T12:00:00.000Z', 'America/Rio_Branco')).toBe('31 dez 2026');
  });
});
