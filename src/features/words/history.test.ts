import { describe, expect, it } from 'vitest';
import type { WordEvent } from '@/domain/words/detail';
import { historyLines, shortDate } from './history';

const event = (patch: Partial<WordEvent>): WordEvent => ({
  kind: 'status',
  from: 'new',
  to: 'learning',
  baseTerm: null,
  term: 'be',
  source: 'triage',
  at: '2026-12-01T12:00:00.000Z',
  ...patch,
});

describe('histórico da palavra', () => {
  it('junta numa linha as formas agrupadas de uma vez e separa as de outra hora', () => {
    const group = (term: string, at: string) => event({ kind: 'group', term, baseTerm: 'be', source: 'words', at });
    const lines = historyLines(
      [
        group('am', '2026-12-03T12:00:10.000Z'),
        group('is', '2026-12-03T12:00:05.000Z'),
        group('are', '2026-12-02T12:00:00.000Z'),
        event({ from: 'learning', to: 'known', source: 'reading', at: '2026-12-02T11:00:00.000Z' }),
        event({}),
      ],
      'be',
    );
    expect(lines.map((line) => line.text)).toEqual([
      'agrupada: am, is',
      'agrupada: are',
      'aprendendo → conhecida',
      'nova → aprendendo',
    ]);
  });

  it('na forma, diz com quem foi agrupada e de quem foi separada', () => {
    const lines = historyLines(
      [event({ kind: 'ungroup', term: 'am', baseTerm: 'be' }), event({ kind: 'group', term: 'am', baseTerm: 'be' })],
      'am',
    );
    expect(lines.map((line) => line.text)).toEqual(['separada de be', 'agrupada com be']);
  });

  it('data curta em português', () => {
    expect(shortDate('2026-12-03T12:00:00.000Z')).toBe('03 dez');
  });
});
