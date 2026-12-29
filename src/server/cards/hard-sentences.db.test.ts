import { and, asc, eq, inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CardKind } from '@/domain/cards';
import type { HardRow } from '@/domain/hard-sentences';
import { newId } from '@/shared/lib/id';
import { card, cardReview, sentence, textTable, textVariant } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { archiveText } from '../texts/texts';
import { removeCards } from './cards';
import { createCardsUser, seedCards, tagText } from './cards.fixtures';
import { recordFreeReview } from './free-review';
import { readHardCount, readHardRows, readHardSentences, readHardTraining } from './hard-sentences';
import { readReviewDeck } from './review';

// Meio-dia de 10/01/2027 em Recife (UTC-3).
const NOW = new Date('2027-01-10T15:00:00.000Z');
// Meio-dia de `ago` dias atrás.
const noon = (ago: number) => new Date(NOW.getTime() - ago * 86_400_000);

type Extra = { round?: number | null; at?: Date; undone?: boolean };
type Seeded = { textId: string; variantId: string; ids: Record<CardKind, string>[]; sentenceIds: string[] };

describe('4.4: frases difíceis (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
    await saveSettings(getDb(), me, { timezone: 'America/Recife' });
  });

  // As três frases do texto e os dois cards de cada uma, na ordem delas.
  async function seed(userId = me): Promise<Seeded> {
    const { textId } = await seedCards(getDb(), userId, { audio: true });
    const found = await getDb()
      .select({ cardId: card.id, kind: card.kind, sentenceId: sentence.id, variantId: textVariant.id })
      .from(card)
      .innerJoin(sentence, eq(sentence.id, card.sentenceId))
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .where(and(eq(card.userId, userId), eq(textVariant.textId, textId)))
      .orderBy(asc(sentence.position));
    const sentenceIds = [...new Set(found.map((row) => row.sentenceId))];
    const ids = sentenceIds.map(
      (id) =>
        Object.fromEntries(found.filter((row) => row.sentenceId === id).map((row) => [row.kind, row.cardId])) as Record<
          CardKind,
          string
        >,
    );
    return { textId, variantId: found[0]?.variantId ?? '', ids, sentenceIds };
  }

  async function answer(cardId: string, ago: number, rating: number, extra: Extra = {}) {
    const [found] = await getDb()
      .select({ userId: card.userId, kind: card.kind, textId: textVariant.textId })
      .from(card)
      .innerJoin(sentence, eq(sentence.id, card.sentenceId))
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .where(eq(card.id, cardId));
    if (!found) throw new Error('card sumido');
    const at = extra.at ?? noon(ago);
    const round = extra.round === undefined ? Math.floor(at.getTime() / 1000) % 1_000_000 : extra.round;
    await getDb()
      .insert(cardReview)
      .values({
        id: newId(),
        userId: found.userId,
        cardId,
        textId: found.textId,
        kind: found.kind,
        rating,
        round,
        reviewedAt: at,
        undoneAt: extra.undone ? NOW : null,
      });
  }

  // Erro em dois dias: o bastante para a frase entrar.
  async function miss(cardId: string, ...days: number[]) {
    for (const ago of days.length ? days : [3, 2]) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await answer(cardId, ago, 1);
    }
  }

  const rows = (userId = me) => readHardRows(getDb(), userId, NOW);
  const listed = async (userId = me) => (await rows(userId)).map((row) => row.sentenceId);
  const training = async (filter: { tag?: string; numbers?: number[] } = {}, userId = me) =>
    (await readHardTraining(getDb(), userId, filter, NOW)).cards.map((item) => item.cardId).sort();
  const kindsOf = (row: HardRow | undefined) => row?.kinds.map(({ kind, errors, cleared }) => [kind, errors, cleared]);

  it('C-01: erro em um dia não basta, em dois basta, e a linha traz a frase e os erros por tipo', async () => {
    const { textId, variantId, ids, sentenceIds } = await seed();
    await miss(ids[0]?.listening ?? '', 3, 2, 1);
    await miss(ids[0]?.reading ?? '', 5);
    await miss(ids[1]?.listening ?? '', 3);
    await getDb().update(textTable).set({ language: 'es', translationLanguage: 'fr' }).where(eq(textTable.id, textId));
    expect(await rows()).toEqual([
      {
        sentenceId: sentenceIds[0],
        textId,
        variantId,
        textNumber: 1,
        textTitle: 'Título',
        language: 'es',
        translationLanguage: 'fr',
        sentencePosition: 0,
        original: 'One.',
        translation: 'tradução',
        startMs: 0,
        endMs: 1000,
        hasAudio: true,
        kinds: [
          { kind: 'listening', cardId: ids[0]?.listening, errors: 3, cleared: false },
          { kind: 'reading', cardId: ids[0]?.reading, errors: 1, cleared: false },
        ],
      },
    ]);
  });

  it('C-01: só "De novo" na revisão normal: Difícil, Bom, Fácil, estudo livre e desfeita não contam', async () => {
    const { ids } = await seed();
    const [a, b, c] = ids.map((item) => item.reading) as [string, string, string];
    await miss(a, 9);
    await answer(a, 8, 2);
    await answer(a, 7, 3);
    await answer(a, 6, 4);
    await miss(b, 9);
    await answer(b, 8, 1, { round: null });
    await miss(c, 9);
    await answer(c, 8, 1, { undone: true });
    expect(await rows()).toEqual([]);
  });

  it('C-01: vale a primeira resposta do card no dia', async () => {
    const { ids, sentenceIds } = await seed();
    const [a, b] = ids.map((item) => item.reading) as [string, string];
    // Acertou primeiro e errou depois: o dia não é de erro.
    await miss(a, 3);
    await answer(a, 2, 3);
    await answer(a, 2, 1, { at: new Date(noon(2).getTime() + 60_000) });
    // Errou primeiro e acertou depois: é; e dois "De novo" no dia contam um.
    await miss(b, 3, 2);
    await answer(b, 2, 3, { at: new Date(noon(2).getTime() + 60_000) });
    await answer(b, 2, 1, { at: new Date(noon(2).getTime() + 120_000) });
    expect(await listed()).toEqual([sentenceIds[1]]);
    expect(kindsOf((await rows())[0])).toEqual([['reading', 2, false]]);
  });

  it('C-01: o dia da estreia não conta, nem pelos passos seguintes dele', async () => {
    const { ids } = await seed();
    const a = ids[0]?.reading ?? '';
    await answer(a, 2, 1, { round: 0 });
    await answer(a, 2, 1, { at: new Date(noon(2).getTime() + 600_000), round: 1 });
    await miss(a, 1);
    expect(await rows()).toEqual([]);
    // Nem como acerto: a estreia certa depois do erro não supera.
    const b = ids[1]?.reading ?? '';
    await miss(b, 5, 4);
    await answer(b, 3, 3);
    await answer(b, 2, 3, { round: 0 });
    expect(kindsOf((await rows())[0])).toEqual([['reading', 2, false]]);
  });

  it('C-01: os dois tipos errados no mesmo dia valem um dia; em dias diferentes, dois', async () => {
    const { ids, sentenceIds } = await seed();
    await miss(ids[0]?.listening ?? '', 3);
    await miss(ids[0]?.reading ?? '', 3);
    await miss(ids[1]?.listening ?? '', 3);
    await miss(ids[1]?.reading ?? '', 2);
    expect(await listed()).toEqual([sentenceIds[1]]);
  });

  it('C-01: a janela é de 30 dias com hoje', async () => {
    const { ids, sentenceIds } = await seed();
    const [a, b] = ids.map((item) => item.reading) as [string, string];
    await miss(a, 2);
    await answer(a, 0, 1, { at: new Date('2026-12-12T03:00:00.000Z') });
    await miss(b, 2);
    await answer(b, 0, 1, { at: new Date('2026-12-12T02:59:59.000Z') });
    expect(await listed()).toEqual([sentenceIds[0]]);
  });

  it('C-01: o dia vira no fuso do usuário', async () => {
    const { ids, sentenceIds } = await seed();
    const a = ids[0]?.reading ?? '';
    // 23h30 e 00h30 em Recife: dois dias, e o mesmo dia em Noronha.
    await answer(a, 0, 1, { at: new Date('2027-01-10T02:30:00.000Z') });
    await answer(a, 0, 1, { at: new Date('2027-01-10T03:30:00.000Z') });
    expect(await listed()).toEqual([sentenceIds[0]]);
    await saveSettings(getDb(), me, { timezone: 'America/Noronha' });
    expect(await rows()).toEqual([]);
  });

  it('C-01: um acerto depois do último erro não supera; dois sim, e um erro novo traz de volta', async () => {
    const { ids, sentenceIds } = await seed();
    const a = ids[0]?.reading ?? '';
    // Acerto antes do último erro não soma.
    await miss(a, 9);
    await answer(a, 8, 3);
    await miss(a, 7);
    await answer(a, 6, 2);
    expect(kindsOf((await rows())[0])).toEqual([['reading', 2, false]]);
    await answer(a, 5, 4);
    expect(await rows()).toEqual([]);
    await miss(a, 4);
    expect(await listed()).toEqual([sentenceIds[0]]);
  });

  it('C-01, C-07: com um tipo superado a frase fica e o treino leva só o outro; com os dois, sai', async () => {
    const { ids } = await seed();
    const { listening = '', reading = '' } = ids[0] ?? {};
    await miss(listening, 9, 8);
    await miss(reading, 7);
    await answer(listening, 6, 3);
    await answer(listening, 5, 3);
    expect(kindsOf((await rows())[0])).toEqual([
      ['listening', 2, true],
      ['reading', 1, false],
    ]);
    expect(await training()).toEqual([reading]);
    await answer(reading, 6, 3);
    await answer(reading, 5, 3);
    expect(await rows()).toEqual([]);
  });

  it('C-01: texto arquivado, tipo desligado e card tirado ficam fora', async () => {
    const { textId, ids, sentenceIds } = await seed();
    await miss(ids[0]?.listening ?? '', 3, 2);
    await miss(ids[1]?.reading ?? '', 3, 2);
    expect(await listed()).toHaveLength(2);
    await saveSettings(getDb(), me, { listeningCards: false });
    expect(await listed()).toEqual([sentenceIds[1]]);
    await removeCards(getDb(), me, sentenceIds[1] ?? '', true);
    expect(await rows()).toEqual([]);
    await saveSettings(getDb(), me, { listeningCards: true });
    expect(await listed()).toEqual([sentenceIds[0]]);
    await archiveText(getDb(), me, textId);
    expect(await rows()).toEqual([]);
  });

  it('D9, C-07: frase sem tradução ou sem marca fica na lista, com os erros, e fora do treino nos dois tipos', async () => {
    const { ids, sentenceIds } = await seed();
    await miss(ids[0]?.reading ?? '');
    await miss(ids[1]?.reading ?? '');
    await miss(ids[2]?.reading ?? '');
    await getDb()
      .update(sentence)
      .set({ translation: '' })
      .where(eq(sentence.id, sentenceIds[0] ?? ''));
    await getDb()
      .update(sentence)
      .set({ startMs: null, endMs: null })
      .where(eq(sentence.id, sentenceIds[1] ?? ''));
    expect(await listed()).toEqual(sentenceIds);
    expect(await training()).toEqual([ids[2]?.reading]);
  });

  it('D8: mais erros primeiro, depois o erro mais recente, depois a ordem do texto', async () => {
    const first = await seed();
    const second = await seed();
    await miss(first.ids[0]?.reading ?? '', 9, 8);
    await miss(first.ids[1]?.reading ?? '', 7, 6);
    await miss(second.ids[0]?.reading ?? '', 7, 6);
    await miss(first.ids[2]?.reading ?? '', 20, 19);
    await miss(first.ids[2]?.listening ?? '', 20);
    expect(await listed()).toEqual([
      first.sentenceIds[2],
      first.sentenceIds[1],
      second.sentenceIds[0],
      first.sentenceIds[0],
    ]);
  });

  it('D9: "poucas respostas" é resposta contada em menos de 2 dias; os textos do filtro são os dos Cards', async () => {
    const { textId, ids } = await seed();
    const other = await seed();
    await tagText(getDb(), me, textId, ['viagem', 'iniciante']);
    await archiveText(getDb(), me, other.textId);
    const list = () => readHardSentences(getDb(), me, NOW);
    const a = ids[0]?.reading ?? '';
    await answer(a, 3, 3);
    await answer(a, 2, 3, { round: 0 });
    await answer(a, 2, 3, { undone: true });
    expect(await list()).toEqual({
      status: 'ok',
      rows: [],
      texts: [{ textId, number: 1, title: 'Título', tags: ['viagem', 'iniciante'] }],
      enough: false,
    });
    await answer(a, 1, 3);
    expect(await list()).toMatchObject({ rows: [], enough: true });
    await saveSettings(getDb(), me, { listeningCards: false, readingCards: true });
    await getDb().delete(card).where(eq(card.userId, me));
    expect((await list()).texts).toEqual([]);
  });

  it('C-07: o filtro vale no treino (tag e textos) e um valor que sumiu cai em "Todos"', async () => {
    const first = await seed();
    const second = await seed();
    await tagText(getDb(), me, second.textId, ['viagem']);
    const a = first.ids[0]?.reading ?? '';
    const b = second.ids[0]?.reading ?? '';
    await miss(a);
    await miss(b);
    expect(await training()).toEqual([a, b].sort());
    expect(await training({ tag: 'viagem' })).toEqual([b]);
    expect(await training({ numbers: [1] })).toEqual([a]);
    expect(await training({ tag: 'sumida' })).toEqual([a, b].sort());
  });

  it('C-07: o treino leva 20 frases treináveis, na ordem da lista', async () => {
    const { variantId, ids } = await seed();
    const more = Array.from({ length: 19 }, (_, at) => ({ sentenceId: newId(), cardId: newId(), at }));
    await getDb()
      .insert(sentence)
      .values(
        more.map(({ sentenceId, at }) => ({
          id: sentenceId,
          variantId,
          position: 3 + at,
          original: `Frase ${at}.`,
          translation: 'tradução',
          startMs: 0,
          endMs: 1000,
        })),
      );
    await getDb()
      .insert(card)
      .values(more.map(({ sentenceId, cardId }) => ({ id: cardId, userId: me, sentenceId, kind: 'reading' })));
    const all = [...ids.map((item) => item.reading), ...more.map((item) => item.cardId)];
    for (const cardId of all) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await miss(cardId);
    }
    // A primeira da lista não dá para treinar: a vaga é da 21ª.
    await getDb().update(sentence).set({ translation: '' }).where(eq(sentence.original, 'One.'));
    expect(await listed()).toHaveLength(22);
    expect(await training()).toEqual(all.slice(1, 21).sort());
  });

  it('C-07: treinar não muda o card, o limite do dia nem a lista', async () => {
    const { textId, ids } = await seed();
    const a = ids[0]?.reading ?? '';
    await miss(a);
    const snapshot = async () => ({
      cards: await getDb().select().from(card).where(eq(card.userId, me)).orderBy(card.id),
      facts: (await readReviewDeck(getDb(), me, NOW)).facts,
      rows: await rows(),
    });
    const before = await snapshot();
    const picked = await training();
    expect(picked).toEqual([a]);
    for (const rating of [3, 1] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      const result = await recordFreeReview(
        getDb(),
        me,
        { id: newId(), userId: me, cardId: a, textId, kind: 'reading', rating, reviewedAt: NOW.toISOString() },
        NOW,
      );
      expect(result).toEqual({ status: 'recorded' });
    }
    expect(await snapshot()).toEqual(before);
    expect(await training()).toEqual(picked);
  });

  // Uma leitura por teste: trocar a view pela tabela tem de derrubar as três.
  describe('C-01: a resposta desfeita não entra em nenhuma leitura', () => {
    async function undone() {
      const { ids } = await seed();
      const a = ids[0]?.reading ?? '';
      await miss(a, 3);
      await answer(a, 2, 1, { undone: true });
    }

    it('lista', async () => {
      await undone();
      expect((await readHardSentences(getDb(), me, NOW)).rows).toEqual([]);
    });

    it('quantidade', async () => {
      await undone();
      expect(await readHardCount(getDb(), me, NOW)).toEqual({ status: 'ok', count: 0 });
    });

    it('treino', async () => {
      await undone();
      expect(await training()).toEqual([]);
    });
  });

  it('C-02: outra conta não aparece em nenhuma leitura, nem nos textos e tags', async () => {
    const mine = await seed();
    const other = await createCardsUser(getDb());
    await saveSettings(getDb(), other, { timezone: 'America/Recife' });
    const theirs = await seed(other);
    await tagText(getDb(), other, theirs.textId, ['alheia']);
    await miss(theirs.ids[0]?.reading ?? '');
    const empty = { status: 'ok', rows: [], enough: false };
    expect(await readHardSentences(getDb(), me, NOW)).toEqual({
      ...empty,
      texts: [{ textId: mine.textId, number: 1, title: 'Título', tags: [] }],
    });
    expect(await readHardCount(getDb(), me, NOW)).toEqual({ status: 'ok', count: 0 });
    expect(await training()).toEqual([]);
    // Uma resposta com o meu usuário num card alheio não traz a frase de lá.
    await getDb()
      .update(cardReview)
      .set({ userId: me })
      .where(inArray(cardReview.cardId, [theirs.ids[0]?.reading ?? '']));
    expect(await rows()).toEqual([]);
    expect(await training()).toEqual([]);
    expect(await readHardCount(getDb(), other, NOW)).toEqual({ status: 'ok', count: 0 });
  });
});
