import { describe, expect, it } from 'vitest';
import { findNextReview } from './review-next';
import { withPending } from './review-pending';
import {
  buildReviewQueue,
  countReviewQueue,
  mix,
  type PendingFact,
  type PendingUndo,
  type QueueCandidate,
  type ReviewFact,
  type ReviewLimits,
  scheduledToday,
} from './review-queue';
import { type CardState, NEW_CARD_STATE } from './review-schedule';
import { type DayWindow, dayWindow } from './today';

// Recife é UTC−3: o dia 23 vai de 03:00Z do dia 23 a 03:00Z do dia 24.
const ZONE = 'America/Recife';
const window = dayWindow(Date.parse('2026-12-23T15:00:00Z'), ZONE);
const NOW = '2026-12-23T15:00:00.000Z';

const card = (cardId: string, overrides: Partial<QueueCandidate> = {}): QueueCandidate => ({
  cardId,
  sentenceId: `s-${cardId}`,
  textId: 't',
  kind: 'reading',
  createdAt: '2026-12-01T00:00:00.000Z',
  sentencePosition: 0,
  archived: false,
  translation: 'Um.',
  hasAudio: true,
  startMs: 0,
  endMs: 1000,
  state: 0,
  reps: 0,
  dueAt: null,
  lastReviewAt: null,
  ...overrides,
});
const due = (cardId: string, dueAt = '2026-12-23T09:00:00.000Z', overrides: Partial<QueueCandidate> = {}) =>
  card(cardId, { state: 2, reps: 3, dueAt, lastReviewAt: '2026-12-10T12:00:00.000Z', ...overrides });
const fact = (cardId: string, round: number, overrides: Partial<ReviewFact> = {}): ReviewFact => ({
  id: `r-${cardId}-${round}`,
  cardId,
  sentenceId: `s-${cardId}`,
  round,
  reviewedAt: NOW,
  ...overrides,
});
const many = (total: number, make: (id: string) => QueueCandidate) =>
  Array.from({ length: total }, (_, at) => make(`c${String(at).padStart(3, '0')}`));
const ids = (cards: readonly QueueCandidate[]) => cards.map((item) => item.cardId).sort();

// Os limites do protótipo: o padrão de Ajustes.
const NEW = 20;
const REVIEWS = 200;
const limits = (overrides: Partial<ReviewLimits> = {}): ReviewLimits => ({
  newPerDay: 20,
  reviewsPerDay: 200,
  newOrder: 'mixed',
  ...overrides,
});

const build = (pool: readonly QueueCandidate[], facts: readonly ReviewFact[], day: DayWindow = window) =>
  buildReviewQueue(pool, facts, day, { limits: limits() });

describe('D1: limites do dia', () => {
  it('20 novos, os mais antigos, e 200 revisões, as mais vencidas', () => {
    const fresh = many(25, (id) => card(`n-${id}`, { createdAt: `2026-12-01T00:00:${id.slice(2)}.000Z` }));
    const old = many(205, (id) =>
      due(`r-${id}`, new Date(Date.parse(NOW) - 1000 * (300 - Number(id.slice(1)))).toISOString()),
    );
    const queue = build([...fresh.toReversed(), ...old.toReversed()], [], window);
    expect([queue.newCount, queue.reviewCount]).toEqual([NEW, REVIEWS]);
    const chosen = new Set(ids(queue.cards));
    expect(chosen.has('n-c019') && !chosen.has('n-c020')).toBe(true);
    expect(chosen.has('r-c199') && !chosen.has('r-c200')).toBe(true);
  });

  it('o respondido no dia desconta; "De novo" e passos do mesmo card não gastam outra vez', () => {
    const fresh = many(30, (id) => card(`n-${id}`));
    const old = many(210, (id) => due(`r-${id}`));
    const facts = [fact('x', 0), fact('x', 1), fact('x', 2), fact('y', 4), fact('y', 5), fact('z', 2)];
    const queue = build([...fresh, ...old], facts, window);
    expect([queue.newCount, queue.reviewCount]).toEqual([NEW - 1, REVIEWS - 2]);
  });

  it('passo em andamento entra mesmo com os limites gastos, e o já respondido vai ao fim', () => {
    const facts = [
      ...many(NEW, (id) => card(`n-${id}`)).map((item) => fact(item.cardId, 0)),
      ...many(REVIEWS, (id) => card(`r-${id}`)).map((item) => fact(item.cardId, 3)),
      fact('volta2', 0, { reviewedAt: '2026-12-23T14:00:00.000Z' }),
      fact('volta1', 0, { reviewedAt: '2026-12-23T13:00:00.000Z' }),
    ];
    const step = (id: string, lastReviewAt: string) =>
      due(id, '2026-12-23T15:01:00.000Z', { state: 1, reps: 1, lastReviewAt });
    const queue = build(
      [step('volta2', '2026-12-23T14:00:00.000Z'), step('volta1', '2026-12-23T13:00:00.000Z'), step('ontem', NOW)],
      facts,
      window,
    );
    expect(queue.cards.map((item) => item.cardId)).toEqual(['ontem', 'volta1', 'volta2']);
  });
});

describe('D2 no fuso: o que é hoje', () => {
  it('vence hoje o que vence antes da meia-noite de Recife, não a de Greenwich', () => {
    const queue = build(
      [due('antes', '2026-12-24T02:59:00.000Z'), due('depois', '2026-12-24T03:00:00.000Z')],
      [],
      window,
    );
    expect(ids(queue.cards)).toEqual(['antes']);
  });

  it('resposta das 23:59 de ontem não gasta o limite de hoje; a das 00:01 gasta', () => {
    const fresh = many(30, (id) => card(`n-${id}`));
    const yesterday = fact('x', 0, { reviewedAt: '2026-12-23T02:59:00.000Z' });
    const today = fact('y', 0, { reviewedAt: '2026-12-23T03:01:00.000Z' });
    expect(build(fresh, [yesterday], window).newCount).toBe(NEW);
    expect(build(fresh, [today], window).newCount).toBe(NEW - 1);
  });
});

describe('2.1a D2 e D6: o que fica fora', () => {
  it('texto arquivado e card sem o que mostrar não entram', () => {
    const queue = build(
      [
        card('ok'),
        card('arquivado', { archived: true }),
        card('sem-traducao', { translation: '' }),
        card('escuta-sem-audio', { kind: 'listening', hasAudio: false }),
        card('escuta-sem-marca', { kind: 'listening', startMs: null }),
      ],
      [],
      window,
    );
    expect(ids(queue.cards)).toEqual(['ok']);
  });
});

describe('D3: Escuta e Leitura nunca no mesmo dia', () => {
  const pair = (listening: Partial<QueueCandidate> = {}, reading: Partial<QueueCandidate> = {}) => [
    card('leitura', { sentenceId: 's', kind: 'reading', ...reading }),
    card('escuta', { sentenceId: 's', kind: 'listening', ...listening }),
  ];
  const review = { state: 2, reps: 2 } as const;
  const chosen = (candidates: QueueCandidate[], facts: ReviewFact[] = []) =>
    ids(build(candidates, facts, window).cards);

  it('dos dois novos entra a Escuta; sem estar pronta, a Leitura', () => {
    expect(chosen(pair())).toEqual(['escuta']);
    expect(chosen(pair({ hasAudio: false }))).toEqual(['leitura']);
  });

  it('passo ganha da revisão, revisão ganha do novo, e entre revisões a mais vencida', () => {
    const older = { ...review, dueAt: '2026-12-15T00:00:00.000Z' };
    const newer = { ...review, dueAt: '2026-12-22T00:00:00.000Z' };
    expect(chosen(pair({}, newer))).toEqual(['leitura']);
    expect(chosen(pair(newer, older))).toEqual(['leitura']);
    expect(chosen(pair(older, { ...newer, state: 1 }))).toEqual(['leitura']);
  });

  it('com um respondido hoje, o outro espera, mesmo vencido há dias; o mesmo card volta', () => {
    const answered = fact('escuta', 0, { sentenceId: 's' });
    const cards = pair(
      { state: 1, reps: 1, dueAt: '2026-12-23T15:01:00.000Z' },
      { ...review, dueAt: '2026-12-01T00:00:00.000Z' },
    );
    expect(chosen(cards, [answered])).toEqual(['escuta']);
    // Respondido e agendado para outro dia: o irmão vencido não ocupa o lugar dele hoje, nem o irmão novo.
    const gone = { ...review, dueAt: '2026-12-30T00:00:00.000Z' };
    expect(chosen(pair(gone, { ...review, dueAt: '2026-12-01T00:00:00.000Z' }), [answered])).toEqual([]);
    expect(chosen(pair(gone), [answered])).toEqual([]);
    // No dia seguinte o outro entra.
    const tomorrow = dayWindow(window.endMs, ZONE);
    expect(ids(build(cards.slice(0, 1), [answered], tomorrow).cards)).toEqual(['leitura']);
  });
});

describe('D5: ordem misturada e estável', () => {
  it('mistura novos e revisões, repete ao recarregar e não mexe nos outros quando um sai', () => {
    const cards = [...many(8, (id) => card(`n-${id}`)), ...many(8, (id) => due(`r-${id}`))];
    const first = build(cards, [], window).cards.map((item) => item.cardId);
    expect(build(cards.toReversed(), [], window).cards.map((item) => item.cardId)).toEqual(first);
    const rest = cards.filter((item) => item.cardId !== first[3]);
    expect(build(rest, [], window).cards.map((item) => item.cardId)).toEqual(first.filter((id) => id !== first[3]));
    const kinds = first.map((id) => id.slice(0, 1)).join('');
    expect(kinds).not.toBe('nnnnnnnnrrrrrrrr');
    expect(kinds).not.toBe('rrrrrrrrnnnnnnnn');
  });
});

describe('próxima revisão', () => {
  it('amanhã conta o que a fila de amanhã teria', () => {
    const cards = [
      due('a', '2026-12-24T12:00:00.000Z'),
      due('b', '2026-12-24T20:00:00.000Z'),
      card('arq', { archived: true }),
    ];
    expect(findNextReview(cards, window, ZONE, limits())).toEqual({ inDays: 1, count: 2 });
  });

  it('sem nada para amanhã, o primeiro dia marcado; sem nada marcado, nulo', () => {
    const cards = [due('a', '2026-12-28T12:00:00.000Z'), due('b', '2027-01-09T12:00:00.000Z')];
    expect(findNextReview(cards, window, ZONE, limits())).toEqual({ inDays: 5, count: 1 });
    expect(findNextReview([], window, ZONE, limits())).toBeNull();
  });
});

describe('2.1c C-01: o limite do dia é um só e corta depois do escopo', () => {
  // 25 novos antigos no texto A e 5 novos no texto de #viagem.
  const pool = [
    ...many(25, (id) => card(`a-${id}`, { textId: 'A' })),
    ...many(5, (id) => card(`v-${id}`, { textId: 'V', createdAt: '2026-12-20T00:00:00.000Z' })),
  ];
  const queue = (textIds: string[] | null, facts: ReviewFact[] = []) =>
    buildReviewQueue(pool, facts, window, { limits: limits(), textIds });

  it('Todos mostra 20 de A; o escopo da tag mostra os 5; respondidos, Todos mostra 15', () => {
    const all = queue(null);
    expect([all.newCount, all.leftNew]).toEqual([20, 10]);
    expect(all.cards.every((item) => item.textId === 'A')).toBe(true);
    const tag = queue(['V']);
    expect([tag.newCount, tag.leftNew]).toEqual([5, 0]);
    const answered = tag.cards.map((item) => fact(item.cardId, 0));
    // Já agendados para outro dia, saem do baralho; o que gastaram continua gasto.
    const rest = pool.filter((item) => item.textId === 'A');
    const after = buildReviewQueue(rest, answered, window, { limits: limits() });
    expect([after.newCount, after.leftNew]).toEqual([15, 10]);
  });

  it('a contagem por texto é o que o escopo mostraria, e a soma pode passar do total', () => {
    const counts = ['A', 'V'].map((textId) => queue([textId]).cards.length);
    expect(counts).toEqual([20, 5]);
    expect(queue(null).cards).toHaveLength(20);
  });

  it('com o limite livre, a soma por texto é o total', () => {
    const wide = { limits: limits({ newPerDay: 100 }) };
    const count = (textIds: string[] | null) => buildReviewQueue(pool, [], window, { ...wide, textIds }).cards.length;
    expect(count(['A']) + count(['V'])).toBe(count(null));
  });

  it('revisões: corta pelo limite e conta o que fica, sem cortar o passo em andamento', () => {
    const cards = [
      ...many(30, (id) => due(`r-${id}`)),
      due('passo', '2026-12-23T15:01:00.000Z', { state: 1, reps: 1 }),
    ];
    const result = buildReviewQueue(cards, [], window, { limits: limits({ reviewsPerDay: 25 }) });
    expect([result.reviewCount, result.leftReviews, result.leftNew]).toEqual([26, 5, 0]);
  });

  it('o irmão bloqueado não entra nem conta como o que fica para amanhã', () => {
    const cards = [
      card('escuta', { sentenceId: 's', kind: 'listening' }),
      card('leitura', { sentenceId: 's' }),
      card('outra'),
    ];
    const answered = fact('escuta', 0, { sentenceId: 's' });
    const result = buildReviewQueue(cards.slice(1), [answered], window, { limits: limits({ newPerDay: 5 }) });
    expect(ids(result.cards)).toEqual(['outra']);
    expect(result.leftNew).toBe(0);
  });

  it('limite de novos em 0: nenhum entra e nenhum "fica para amanhã"', () => {
    const result = buildReviewQueue(pool, [], window, { limits: limits({ newPerDay: 0 }) });
    expect([result.cards.length, result.leftNew]).toEqual([0, 0]);
  });

  it('limite baixado abaixo do já respondido não fica negativo', () => {
    const facts = many(10, (id) => card(`x-${id}`)).map((item) => fact(item.cardId, 0));
    const result = buildReviewQueue(pool, facts, window, { limits: limits({ newPerDay: 5 }) });
    expect([result.cards.length, result.leftNew]).toEqual([0, 30]);
  });
});

describe('2.1c D12: novos no fim', () => {
  const cards = [
    ...many(8, (id) => card(`n-${id}`)),
    ...many(8, (id) => due(`r-${id}`)),
    due('volta', '2026-12-23T15:01:00.000Z', { state: 1, reps: 1 }),
  ];
  const facts = [fact('volta', 0)];
  const order = (newOrder: ReviewLimits['newOrder']) =>
    buildReviewQueue(cards, facts, window, { limits: limits({ newOrder }) })
      .cards.map((item) => item.cardId.slice(0, 1))
      .join('');

  it('revisões, depois novos, depois o que volta', () => {
    expect(order('last')).toBe('rrrrrrrrnnnnnnnnv');
    expect(order('mixed')).not.toBe('rrrrrrrrnnnnnnnnv');
  });
});

describe('2.1c D20: agendados para hoje', () => {
  const both = (id: string, overrides: Partial<QueueCandidate> = {}) =>
    (['listening', 'reading'] as const).map((kind) =>
      due(`${kind}-${id}`, undefined, { kind, sentenceId: id, ...overrides }),
    );

  it('conta todo agendado que vence até o fim do dia, sem limite; novos e futuros ficam fora', () => {
    const cards = [...many(210, (id) => due(`r-${id}`)), due('amanha', '2026-12-24T12:00:00.000Z'), card('novo')];
    expect(scheduledToday(cards, [], window)).toBe(210);
  });

  it('Escuta e Leitura vencidas da mesma frase contam uma vez: hoje é o "Revisar" mais o que fica para amanhã', () => {
    const cards = Array.from({ length: 27 }, (_, at) => both(`s${at}`)).flat();
    const queue = buildReviewQueue(cards, [], window, { limits: limits({ reviewsPerDay: 25 }) });
    expect([queue.cards.length, queue.leftReviews, scheduledToday(cards, [], window)]).toEqual([25, 2, 27]);
  });

  it('o irmão de quem foi respondido hoje não conta; o respondido conta se ainda volta hoje', () => {
    const [heard, read] = both('a');
    const [, again] = both('b');
    const cards = [
      { ...heard, dueAt: '2026-12-25T12:00:00.000Z' },
      read,
      { ...again, state: 1 as const },
    ] as QueueCandidate[];
    const facts = [fact('listening-a', 1, { sentenceId: 'a' }), fact('reading-b', 1, { sentenceId: 'b' })];
    expect(scheduledToday(cards, facts, window)).toBe(1);
    // A resposta de ontem não segura o irmão.
    const yesterday = facts.map((item) => ({ ...item, reviewedAt: '2026-12-22T12:00:00.000Z' }));
    expect(scheduledToday(cards, yesterday, window)).toBe(2);
  });

  it('a resposta que só está no aparelho segura o irmão', () => {
    const cards = both('a');
    const pending: PendingFact = {
      id: 'p',
      cardId: 'listening-a',
      sentenceId: 'a',
      round: 3,
      reviewedAt: NOW,
      next: { ...NEW_CARD_STATE, state: 2, reps: 4, dueAt: '2026-12-30T12:00:00.000Z', lastReviewAt: NOW },
    };
    const after = withPending(cards, [], [pending]);
    expect([scheduledToday(cards, [], window), scheduledToday(after.pool, after.facts, window)]).toEqual([1, 0]);
  });
});

describe('2.1c C-03: withPending desconta antes da conta', () => {
  const later = { ...NEW_CARD_STATE, state: 2 as const, reps: 1, dueAt: '2026-12-31T00:00:00.000Z', lastReviewAt: NOW };
  const pending = (cardId: string, overrides: Partial<PendingFact> = {}): PendingFact => ({
    id: `p-${cardId}`,
    cardId,
    sentenceId: `s-${cardId}`,
    round: 0,
    reviewedAt: NOW,
    next: later,
    ...overrides,
  });
  const queue = (
    pool: QueueCandidate[],
    facts: ReviewFact[],
    items: PendingFact[],
    textIds: string[] | null = null,
  ) => {
    const merged = withPending(pool, facts, items);
    return buildReviewQueue(merged.pool, merged.facts, window, { limits: limits({ newPerDay: 5 }), textIds });
  };

  it('o respondido sai e gasta o limite, mesmo fora do escopo', () => {
    const pool = [card('fora', { textId: 'A' }), ...many(8, (id) => card(`v-${id}`, { textId: 'V' }))];
    const result = queue(pool, [], [pending('fora')], ['V']);
    expect([result.newCount, result.leftNew]).toEqual([4, 4]);
  });

  it('a mesma resposta, pelo mesmo id, conta uma vez: repetida na fila ou já gravada', () => {
    const pool = many(8, (id) => card(`n-${id}`));
    // Card removido depois de gravado: a resposta só se reconhece pelo id.
    const saved: ReviewFact = { id: 'p-x', cardId: null, sentenceId: null, round: 0, reviewedAt: NOW };
    expect(queue(pool, [saved], [pending('x'), pending('x')]).newCount).toBe(4);
    expect(queue(pool, [], [pending('x'), pending('x')]).newCount).toBe(4);
    expect(withPending(pool, [saved], [pending('x')]).facts).toEqual([saved]);
  });

  it('o que está em passo volta ao fim com o estado novo, e o irmão espera', () => {
    const pool = [card('a', { sentenceId: 's', kind: 'listening' }), card('irmao', { sentenceId: 's' }), card('b')];
    const step = { ...later, state: 1 as const, dueAt: '2026-12-23T15:01:00.000Z' };
    const result = queue(pool, [], [pending('a', { sentenceId: 's', next: step })]);
    expect(result.cards.map((item) => item.cardId)).toEqual(['b', 'a']);
    expect(result.cards[1]).toMatchObject({ reps: 1, state: 1 });
  });

  it('vale a resposta mais nova do card, e a que o servidor já tem não mexe nele', () => {
    const second = pending('a', { id: 'p2', round: 1, next: { ...later, reps: 2 } });
    expect(withPending([card('a')], [], [second, pending('a')]).pool[0]).toMatchObject({ reps: 2 });
    const current = due('a');
    expect(withPending([current], [], [pending('a', { round: 2 })]).pool).toEqual([current]);
  });
});

describe('2.1c: a virada da meia-noite não perde nem prende card', () => {
  // 23:55 no Recife: o passo de "Errei" vence 00:05, já no dia seguinte.
  const answered = '2026-12-24T02:55:00.000Z';
  const step = {
    ...NEW_CARD_STATE,
    state: 1 as const,
    reps: 4,
    dueAt: '2026-12-24T03:05:00.000Z',
    lastReviewAt: answered,
  };
  const pending: PendingFact = { id: 'p', cardId: 'a', sentenceId: 's-a', round: 3, reviewedAt: answered, next: step };
  const tomorrow = dayWindow(window.endMs, ZONE);

  it('sai da contagem de hoje e entra na de amanhã, ainda na fila ou já gravado', () => {
    const queued = withPending([due('a')], [], [pending]);
    expect(build(queued.pool, queued.facts).cards).toEqual([]);
    expect(ids(build(queued.pool, queued.facts, tomorrow).cards)).toEqual(['a']);
    const stored = [card('a', { ...step })];
    expect(build(stored, [fact('a', 3, { reviewedAt: answered })]).cards).toEqual([]);
    expect(ids(build(stored, [fact('a', 3, { reviewedAt: answered })], tomorrow).cards)).toEqual(['a']);
  });
});

describe('2.1c D5: ordem do estudo livre', () => {
  it('embaralha pela sorte recebida, sem perder nem repetir', () => {
    const draws = [0.9, 0.1, 0.5];
    expect(mix(['a', 'b', 'c'], () => draws.shift() ?? 0)).toEqual(['b', 'c', 'a']);
  });
});

describe('4.1: contar sem montar a fila', () => {
  it('dá os mesmos números da fila, com respondidos, passos, irmãos, escopo e os dois limites', () => {
    const pool = [
      card('n1'),
      card('n2', { textId: 'u' }),
      card('n3'),
      card('n4', { sentenceId: 's-n1', kind: 'listening' }),
      due('r1'),
      due('r2', '2026-12-22T09:00:00.000Z', { textId: 'u' }),
      due('r3'),
      due('passo', NOW, { state: 1 }),
      due('voltou', NOW, { state: 1 }),
      card('antigo', { archived: true }),
    ];
    const facts = [fact('voltou', 1), fact('n3', 0)];
    for (const textIds of [null, ['t'], ['u']]) {
      for (const bounds of [limits(), limits({ newPerDay: 2, reviewsPerDay: 2 }), limits({ newPerDay: 0 })]) {
        const options = { limits: bounds, textIds };
        const { newCount, reviewCount } = buildReviewQueue(pool, facts, window, options);
        expect(countReviewQueue(pool, facts, window, options)).toEqual({ newCount, reviewCount });
      }
    }
    expect(countReviewQueue(pool, facts, window, { limits: limits() })).toEqual({ newCount: 3, reviewCount: 5 });
  });
});

describe('4.5 C-04: withPending com respostas desfeitas', () => {
  const before: CardState = {
    ...NEW_CARD_STATE,
    state: 2,
    reps: 3,
    dueAt: '2026-12-23T09:00:00.000Z',
    lastReviewAt: '2026-12-10T12:00:00.000Z',
  };
  const undone = (cardId: string, overrides: Partial<PendingUndo> = {}): PendingUndo => ({
    answerId: `a-${cardId}`,
    cardId,
    round: 3,
    reviewedAt: NOW,
    previous: before,
    ...overrides,
  });
  // Como o servidor ainda o devolve: a resposta gravada, o desfazer não. O desfeito não é o primeiro do baralho.
  const read = (cardId: string, overrides: Partial<QueueCandidate> = {}) =>
    due(cardId, '2026-12-30T12:00:00.000Z', { reps: 4, lastReviewAt: NOW, ...overrides });
  const pool = [read('outro'), read('a'), read('b')];
  const facts = [fact('outro', 3), fact('a', 3, { id: 'a-a' }), fact('b', 3)];

  it('o card volta ao estado de antes e a resposta sai do dia', () => {
    const merged = withPending(pool, facts, [], [undone('a')]);
    expect(merged.pool[1]).toMatchObject(before);
    expect([merged.pool[0], merged.pool[2]]).toEqual([pool[0], pool[2]]);
    expect(merged.facts.map((item) => item.id)).toEqual(['r-outro-3', 'r-b-3']);
  });

  it('a resposta desfeita que ainda está na fila não se aplica', () => {
    const next = { ...NEW_CARD_STATE, state: 2 as const, reps: 4, dueAt: NOW, lastReviewAt: NOW };
    const item = { id: 'a-a', cardId: 'a', sentenceId: 's-a', round: 3, reviewedAt: NOW, next };
    const stale = [due('outro'), due('a'), due('b')];
    const merged = withPending(stale, [], [item], [undone('a')]);
    expect(merged).toEqual({ pool: stale, facts: [] });
  });

  it('compara o horário efetivo: relógio atrasado ainda reconhece o card', () => {
    const late = undone('a', { reviewedAt: '2026-12-01T00:00:00.000Z' });
    const floored = [read('a', { lastReviewAt: before.lastReviewAt })];
    expect(withPending(floored, [], [], [late]).pool[0]).toMatchObject(before);
  });

  it('o card que já mudou por outra resposta fica como está', () => {
    const answered = [read('a', { lastReviewAt: '2026-12-23T15:05:00.000Z' }), read('b', { reps: 5 })];
    expect(withPending(answered, [], [], [undone('a'), undone('b')]).pool).toEqual(answered);
  });

  it('a nova nota depois do desfazer entra sobre o estado de antes', () => {
    const next = {
      ...NEW_CARD_STATE,
      state: 1 as const,
      reps: 4,
      dueAt: NOW,
      lastReviewAt: '2026-12-23T15:05:00.000Z',
    };
    const again = { id: 'b-1', cardId: 'a', sentenceId: 's-a', round: 3, reviewedAt: next.lastReviewAt, next };
    expect(withPending(pool, facts, [again], [undone('a')]).pool[1]).toMatchObject(next);
  });
});
