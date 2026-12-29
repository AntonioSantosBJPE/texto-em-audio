import { describe, expect, it } from 'vitest';
import { HARD_TRAINING_SIZE, type HardRow, hardIn, trainingPick } from './hard-sentences';

const row = (name: string, extra: Partial<HardRow> = {}): HardRow => ({
  sentenceId: name,
  textId: 't1',
  variantId: 'v1',
  textNumber: 1,
  textTitle: 'Texto',
  language: 'en',
  translationLanguage: 'pt-BR',
  sentencePosition: 0,
  original: name,
  translation: 'tradução',
  startMs: 0,
  endMs: 1000,
  hasAudio: true,
  kinds: [{ kind: 'reading', cardId: `${name}-r`, errors: 2, cleared: false }],
  ...extra,
});

describe('4.4: frases difíceis no domínio', () => {
  it('C-04: o filtro fica com os textos pedidos, na mesma ordem; "Todos" não filtra', () => {
    const rows = [row('a'), row('b', { textId: 't2' }), row('c')];
    expect(hardIn(rows, ['t1']).map((item) => item.sentenceId)).toEqual(['a', 'c']);
    expect(hardIn(rows, null).map((item) => item.sentenceId)).toEqual(['a', 'b', 'c']);
    expect(hardIn(rows, [])).toEqual([]);
  });

  it('C-07: sem tradução ou sem áudio marcado a frase inteira fica fora, também na Leitura', () => {
    const rows = [
      row('sem-traducao', { translation: ' ' }),
      row('sem-audio', { hasAudio: false }),
      row('sem-marca', { startMs: null, endMs: null }),
      row('inteira'),
    ];
    expect(trainingPick(rows).cardIds).toEqual(['inteira-r']);
  });

  it('C-07: só os tipos ainda não superados', () => {
    const both = row('a', {
      kinds: [
        { kind: 'listening', cardId: 'escuta', errors: 3, cleared: true },
        { kind: 'reading', cardId: 'leitura', errors: 1, cleared: false },
      ],
    });
    expect(trainingPick([both]).cardIds).toEqual(['leitura']);
  });

  it('C-07: as 20 primeiras que dão para treinar, contadas depois de tirar as que não dão', () => {
    const rows = [row('fora', { hasAudio: false }), ...Array.from({ length: 25 }, (_, at) => row(`f${at}`))];
    const picked = trainingPick(rows).rows.map((item) => item.sentenceId);
    expect(picked).toHaveLength(HARD_TRAINING_SIZE);
    expect([picked[0], picked.at(-1)]).toEqual(['f0', 'f19']);
  });
});
