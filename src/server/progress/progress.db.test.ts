import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { summarize } from '@/domain/progress/summary';
import type { Phase } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { seedCards, tagText } from '../cards/cards.fixtures';
import { audioFile, card, cardReview, listen, studySession, textTable, textVariant, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { deleteText, listTexts } from '../texts/texts';
import { recordWordOp } from '../words/apply';
import { readProgress } from './progress';

// 9h de 10/03 em Recife (UTC-3).
const NOW = new Date('2027-03-10T12:00:00.000Z');

async function createUser(db: TestDb) {
  const id = newId();
  await db.insert(user).values({ id, name: 'eu', email: `${id}@exemplo.com` });
  return id;
}

describe('C-02 e C-07: leitura do Progresso (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  let numbers = 0;
  beforeEach(async () => {
    me = await createUser(getDb());
    other = await createUser(getDb());
    await saveSettings(getDb(), me, { timezone: 'America/Recife' });
  });

  // `audio`: a duração em cada variante, na ordem; `null` é variante sem áudio.
  async function createText(
    options: { userId?: string; phase?: Phase; archived?: boolean; audio?: (number | null)[] } = {},
  ) {
    const userId = options.userId ?? me;
    const id = newId();
    numbers += 1;
    await getDb()
      .insert(textTable)
      .values({
        id,
        userId,
        number: numbers,
        title: 't',
        language: 'en',
        translationLanguage: 'pt-BR',
        phase: options.phase ?? 'new',
        archivedAt: options.archived ? NOW : null,
      });
    const variants: string[] = [];
    for (const [position, durationMs] of (options.audio ?? []).entries()) {
      const variantId = newId();
      const audioFileId = durationMs === null ? null : newId();
      if (audioFileId !== null) {
        // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
        await getDb()
          .insert(audioFile)
          .values({
            id: audioFileId,
            userId,
            storageKey: audioFileId,
            fileName: 'a.mp3',
            mimeType: 'audio/mpeg',
            sizeBytes: 1,
            durationMs,
            peaks: [1],
            status: 'ready',
          });
      }
      await getDb().insert(textVariant).values({ id: variantId, textId: id, position, audioFileId });
      variants.push(variantId);
    }
    return { id, variants };
  }

  const session = (textId: string | null, startedAt: string, activeSeconds: number, userId = me) =>
    getDb()
      .insert(studySession)
      .values({
        id: newId(),
        userId,
        textId,
        mode: textId === null ? 'cards' : 'playlist',
        startedAt: new Date(startedAt),
        endedAt: new Date(startedAt),
        activeSeconds,
      });
  const heard = (textId: string, variantId: string | null, listenedAt: string, userId = me) =>
    getDb()
      .insert(listen)
      .values({
        id: newId(),
        userId,
        textId,
        variantId,
        phase: 'new',
        source: 'study',
        listenedAt: new Date(listenedAt),
      });
  const read = (tag?: string) => readProgress(getDb(), me, tag === undefined ? {} : { tag }, NOW);
  const days = async (tag?: string) =>
    (await read(tag)).days.map(({ day, seconds, listens, audioMs }) => [day, seconds, listens, audioMs]);

  it('conta nova: nada, e nada de outro usuário', async () => {
    const text = await createText({ userId: other, phase: 'done', audio: [1000] });
    await session(text.id, '2027-03-10T11:00:00Z', 60, other);
    await heard(text.id, text.variants[0] ?? null, '2027-03-10T11:00:00Z', other);
    await tagText(getDb(), other, text.id, ['viagem']);
    expect(await read('viagem')).toMatchObject({
      today: '2027-03-10',
      tag: null,
      tags: [],
      hasActivity: false,
      days: [],
      goal: { current: 20, changes: [] },
      texts: { new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 0 },
    });
  });

  it('soma por dia todos os modos, com a sessão inteira no dia em que começou (D3, D4)', async () => {
    const text = await createText();
    await session(text.id, '2027-03-09T02:59:00Z', 300);
    await session(text.id, '2027-03-09T03:00:00Z', 100);
    await session(null, '2027-03-09T15:00:00Z', 20);
    expect(await days()).toEqual([
      ['2027-03-08', 300, 0, 0],
      ['2027-03-09', 120, 0, 0],
    ]);
    expect((await read()).hasActivity).toBe(true);
  });

  it('horas de áudio: a variante da escuta e, sem ela ou sem áudio, a primeira do texto com áudio (D5)', async () => {
    const two = await createText({ audio: [null, 5000, 9000] });
    const silent = await createText({ audio: [null] });
    await heard(two.id, two.variants[2] ?? null, '2027-03-01T12:00:00Z');
    await heard(two.id, two.variants[1] ?? null, '2027-03-02T12:00:00Z');
    await heard(two.id, two.variants[0] ?? null, '2027-03-03T12:00:00Z');
    await heard(two.id, null, '2027-03-04T12:00:00Z');
    await heard(silent.id, silent.variants[0] ?? null, '2027-03-05T12:00:00Z');
    await heard(two.id, two.variants[2] ?? null, '2027-03-05T13:00:00Z');
    expect(await days()).toEqual([
      ['2027-03-01', 0, 1, 9000],
      ['2027-03-02', 0, 1, 5000],
      ['2027-03-03', 0, 1, 5000],
      ['2027-03-04', 0, 1, 5000],
      ['2027-03-05', 0, 2, 9000],
    ]);
  });

  it('textos por fase: arquivado só conta se concluído (D10)', async () => {
    await createText();
    await createText({ phase: 'practicing' });
    await createText({ phase: 'practicing', archived: true });
    await createText({ phase: 'done' });
    await createText({ phase: 'done', archived: true });
    expect((await read()).texts).toEqual({ new: 1, unraveling: 0, practicing: 1, mastering: 0, done: 2 });
  });

  it('com tag: só os textos que a têm, sem a sessão de cards; tags da maior para a menor (D15, D17)', async () => {
    const tagged = await createText({ phase: 'done', audio: [4000] });
    const also = await createText({ archived: true });
    const out = await createText({ phase: 'mastering', audio: [8000] });
    await tagText(getDb(), me, tagged.id, ['viagem']);
    await tagText(getDb(), me, out.id, ['aulas']);
    // A mesma tag em dois textos, um deles arquivado.
    await getDb().execute(
      sql`insert into text_tag (text_id, tag_id, position)
        select ${also.id}, tag_id, 0 from text_tag where text_id = ${tagged.id}`,
    );
    await session(tagged.id, '2027-03-09T12:00:00Z', 60);
    await session(out.id, '2027-03-09T12:00:00Z', 600);
    await session(null, '2027-03-09T12:00:00Z', 900);
    await heard(tagged.id, null, '2027-03-09T12:00:00Z');
    await heard(out.id, null, '2027-03-09T12:00:00Z');

    const result = await read('viagem');
    expect(result.tag).toBe('viagem');
    expect(result.tags).toEqual([
      { name: 'viagem', texts: 2 },
      { name: 'aulas', texts: 1 },
    ]);
    expect(await days('viagem')).toEqual([['2027-03-09', 60, 1, 4000]]);
    expect(result.texts).toEqual({ new: 0, unraveling: 0, practicing: 0, mastering: 0, done: 1 });
    expect(await days('nao-existe')).toEqual([['2027-03-09', 1560, 2, 12000]]);
    expect((await read('nao-existe')).tag).toBeNull();
  });

  it('o dia só com resposta de card existe, no geral e com a tag do texto', async () => {
    const tagged = await createText();
    await tagText(getDb(), me, tagged.id, ['viagem']);
    await session(tagged.id, '2027-03-08T12:00:00Z', 60);
    await getDb()
      .insert(cardReview)
      .values({ id: newId(), userId: me, textId: tagged.id, kind: 'reading', rating: 3, round: 1, reviewedAt: NOW });
    const answered = { day: '2027-03-10', seconds: 0, listens: 0, audioMs: 0, answers: 1, firsts: 0, correct: 0 };
    for (const tag of [undefined, 'viagem']) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      const result = await read(tag);
      expect(result.days.map((row) => row.day)).toEqual(['2027-03-08', '2027-03-10']);
      expect(result.days[1]).toEqual(answered);
      expect(result.hasActivity).toBe(true);
    }
  });

  it('a leitura inteira junta estudo, escutas, respostas, palavras, cards e mais ouvidos, no geral e com tag', async () => {
    const tagged = await seedCards(getDb(), me, { audio: true });
    const plain = await seedCards(getDb(), me);
    await tagText(getDb(), me, tagged.textId, ['viagem']);
    await session(tagged.textId, '2027-03-09T12:00:00Z', 60);
    await session(plain.textId, '2027-03-09T12:00:00Z', 30);
    await heard(tagged.textId, null, '2027-03-09T12:00:00Z');
    await heard(plain.textId, null, '2027-01-01T12:00:00Z');
    await heard(plain.textId, null, '2027-01-01T13:00:00Z');
    const [first] = await getDb().select().from(card).where(eq(card.userId, me)).orderBy(card.id).limit(1);
    await getDb().insert(cardReview).values({
      id: newId(),
      userId: me,
      cardId: first?.id,
      textId: tagged.textId,
      kind: 'reading',
      rating: 3,
      round: 1,
      reviewedAt: NOW,
    });
    // As duas sementes têm as mesmas frases: `one`, `two` e `three`.
    const op = {
      kind: 'status' as const,
      terms: ['one'],
      status: 'known' as const,
      id: newId(),
      at: '2027-03-08T12:00:00.000Z',
      source: 'words' as const,
      language: 'en' as const,
      userId: me,
    };
    expect((await recordWordOp(getDb(), me, op, NOW)).status).toBe('applied');

    const general = await read();
    expect(general.days).toEqual([
      { day: '2027-01-01', seconds: 0, listens: 2, audioMs: 0, answers: 0, firsts: 0, correct: 0 },
      { day: '2027-03-09', seconds: 90, listens: 1, audioMs: 9000, answers: 0, firsts: 0, correct: 0 },
      { day: '2027-03-10', seconds: 0, listens: 0, audioMs: 0, answers: 1, firsts: 1, correct: 1 },
    ]);
    const words = {
      now: 1,
      percent: 33,
      series: [
        { day: '2027-03-08', known: 1 },
        { day: '2027-03-09', known: 1 },
        { day: '2027-03-10', known: 1 },
      ],
    };
    expect(general.words).toEqual(words);
    expect(general.cards).toEqual({ total: 12, mature: 0 });
    const ids = (period: keyof typeof general.top) => general.top[period].map((row) => [row.textId, row.listens]);
    expect(ids('7d')).toEqual([[tagged.textId, 1]]);
    expect(ids('tudo')).toEqual([
      [plain.textId, 2],
      [tagged.textId, 1],
    ]);

    const withTag = await read('viagem');
    expect(withTag.days.map((row) => [row.day, row.seconds, row.listens, row.answers])).toEqual([
      ['2027-03-09', 60, 1, 0],
      ['2027-03-10', 0, 0, 1],
    ]);
    expect(withTag.words).toEqual(words);
    expect(withTag.cards).toEqual({ total: 6, mature: 0 });
    expect(withTag.top.tudo.map((row) => row.textId)).toEqual([tagged.textId]);
  });

  it('o relógio adiantado, na virada, não joga sessão nem escuta para fora dos totais', async () => {
    const text = await createText({ audio: [4000] });
    // Agora são 23h58 de 10/03 em Recife; o aparelho marca 00h02 de 11.
    await session(text.id, '2027-03-11T03:02:00Z', 60);
    await heard(text.id, null, '2027-03-11T03:02:00Z');
    const result = await readProgress(getDb(), me, {}, new Date('2027-03-11T02:58:00Z'));
    expect(result.today).toBe('2027-03-10');
    expect(summarize(result, '7d', null).totals).toMatchObject({ seconds: 60, listens: 1, audioMs: 4000 });
  });

  it('com tag sem estudo, a conta continua tendo atividade (D19)', async () => {
    const tagged = await createText();
    await tagText(getDb(), me, tagged.id, ['viagem']);
    await session(null, '2027-03-09T12:00:00Z', 900);
    expect(await read('viagem')).toMatchObject({ tag: 'viagem', days: [], hasActivity: true });
  });

  it('só uma escuta, ou só uma resposta de card, já é atividade (D19)', async () => {
    const text = await createText();
    await heard(text.id, null, '2027-03-09T12:00:00Z');
    expect((await read()).hasActivity).toBe(true);
    await getDb().delete(listen).where(eq(listen.userId, me));
    expect((await read()).hasActivity).toBe(false);
    await getDb()
      .insert(cardReview)
      .values({ id: newId(), userId: me, textId: text.id, kind: 'reading', rating: 3, reviewedAt: NOW });
    expect((await read()).hasActivity).toBe(true);
  });

  it('4.5 C-02: só resposta desfeita não é atividade, e o texto continua só arquivável', async () => {
    const text = await createText();
    await getDb().insert(cardReview).values({
      id: newId(),
      userId: me,
      textId: text.id,
      kind: 'reading',
      rating: 3,
      round: 0,
      reviewedAt: NOW,
      undoneAt: NOW,
    });
    expect(await read()).toMatchObject({ hasActivity: false, days: [] });
    expect((await listTexts(getDb(), me))[0]).toMatchObject({ hasHistory: true });
    expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'has_history' });
  });
});
