import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { retentionPercent } from '@/domain/card-stats';
import type { WordStatus } from '@/domain/words/count';
import { newId } from '@/shared/lib/id';
import type { ApplyWordOpInput } from '@/shared/words/schemas';
import { readCardStats } from '../cards/card-stats';
import { createCardsUser, seedCards, tagText } from '../cards/cards.fixtures';
import { card, cardReview, listen } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { readSettings, saveSettings } from '../settings/settings';
import { archiveText, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { recordWordOp } from '../words/apply';
import { readCards, readTopTexts, readWords } from './knowledge';

// Meio-dia de 10/01/2027 em Recife (UTC-3).
const NOW = new Date('2027-01-10T15:00:00.000Z');
const TODAY = '2027-01-10';
const scope = (tagName: string | null = null) => ({ timezone: 'America/Recife' as const, today: TODAY, tag: tagName });

type Body = ApplyWordOpInput extends infer Input
  ? Input extends ApplyWordOpInput
    ? Omit<Input, 'id' | 'at' | 'source' | 'language' | 'userId'>
    : never
  : never;

describe('3.1: palavras, cards e mais ouvidos (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
    await saveSettings(getDb(), me, { timezone: 'America/Recife' });
  });

  async function text(originals: string[], tagName?: string, userId = me) {
    const result = await saveText(
      getDb(),
      userId,
      draft({
        variants: [
          {
            label: '',
            fullTranslation: '',
            audioFileId: null,
            sentences: originals.map((original) => ({
              original,
              endsParagraph: false,
              translation: '',
              note: '',
              startMs: null,
              endMs: null,
            })),
          },
        ],
      }),
    );
    if (result.status !== 'saved') throw new Error(result.status);
    if (tagName) await tagText(getDb(), userId, result.text.id, [tagName]);
    return result.text.id;
  }

  async function op(body: Body, at: string, userId = me) {
    const input = { ...body, id: newId(), at, source: 'words', language: 'en', userId } as ApplyWordOpInput;
    expect((await recordWordOp(getDb(), userId, input, NOW)).status).toBe('applied');
  }
  const status = (terms: string[], value: WordStatus, day: string, userId = me) =>
    op({ kind: 'status', terms, status: value }, `${day}T12:00:00.000Z`, userId);
  const group = (term: string, baseTerm: string, day: string) =>
    op({ kind: 'group', term, baseTerm }, `${day}T12:00:00.000Z`);
  const ungroup = (term: string, day: string) => op({ kind: 'ungroup', term }, `${day}T12:00:00.000Z`);

  describe('curva de palavras (C-05)', () => {
    const words = (tagName: string | null = null) => readWords(getDb(), me, scope(tagName));
    const lastIsNow = async (tagName: string | null = null) => {
      const { now, series } = await words(tagName);
      expect(series.at(-1)).toEqual({ day: TODAY, known: now });
      return now;
    };

    it('sem escolha não há curva; a porcentagem da tag já vale', async () => {
      await text(['Go went.'], 'a');
      expect(await words('a')).toEqual({ now: 0, percent: 0, series: [] });
    });

    it('o último ponto é a situação atual depois de agrupar, separar, ignorar e voltar atrás', async () => {
      // `go` e `be` não estão no texto da tag: `go` é base de formas dela e `be` nasce ao agrupar.
      await text(['Went gone was cat dog.'], 'a');
      await text(['Go sun.']);

      await status(['went', 'gone', 'was', 'sun'], 'known', '2027-01-05');
      expect(await lastIsNow()).toBe(4);
      expect(await lastIsNow('a')).toBe(3);

      // Agrupar numa base que já existe (nova) e noutra que nasce com o status da forma.
      await status(['go'], 'known', '2027-01-06');
      await group('went', 'go', '2027-01-06');
      await group('gone', 'go', '2027-01-06');
      await group('was', 'be', '2027-01-06');
      expect(await lastIsNow()).toBe(3);
      expect(await lastIsNow('a')).toBe(2);

      // A base com formas vai para outra base, que leva as formas.
      await status(['cat'], 'learning', '2027-01-07');
      await group('go', 'cat', '2027-01-07');
      expect(await lastIsNow()).toBe(2);
      expect(await lastIsNow('a')).toBe(1);

      // Marcar pela forma muda a unidade.
      await status(['went'], 'known', '2027-01-08');
      expect(await lastIsNow('a')).toBe(2);
      await ungroup('went', '2027-01-08');
      expect(await lastIsNow('a')).toBe(3);

      await status(['cat'], 'ignored', '2027-01-09');
      expect(await lastIsNow('a')).toBe(2);
      await status(['cat'], 'known', '2027-01-10');
      expect(await lastIsNow('a')).toBe(3);
      expect(await lastIsNow()).toBe(4);

      expect((await words()).series.map((point) => [point.day.slice(8), point.known])).toEqual([
        ['05', 4],
        ['06', 3],
        ['07', 2],
        ['08', 4],
        ['09', 3],
        ['10', 4],
      ]);
      expect((await words('a')).series.map((point) => point.known)).toEqual([3, 2, 1, 3, 2, 3]);
      // As unidades da tag: be, cat, went e dog (nova); três conhecidas.
      expect((await words('a')).percent).toBe(75);
    });

    it('a escolha antiga que chega atrasada entra no dia dela', async () => {
      await text(['Cat dog.']);
      await status(['cat'], 'known', '2027-01-08');
      // Feita sem rede, antes, em outra palavra.
      await status(['dog'], 'known', '2027-01-05');

      expect((await words()).series.map((point) => point.known)).toEqual([1, 1, 1, 2, 2, 2]);
    });

    it('escolhas da mesma palavra com o mesmo horário valem na ordem em que foram gravadas', async () => {
      await text(['Cat.']);
      // O ID vem do aparelho e não diz a ordem: a segunda escolha tem o menor.
      const [smaller, bigger] = [newId(), newId()].sort() as [string, string];
      const mark = async (id: string, value: WordStatus) => {
        const op = { kind: 'status' as const, terms: ['cat'], status: value, id, at: '2027-01-08T12:00:00.000Z' };
        const input = { ...op, source: 'words' as const, language: 'en' as const, userId: me };
        expect((await recordWordOp(getDb(), me, input, NOW)).status).toBe('applied');
      };
      await mark(bigger, 'known');
      await mark(smaller, 'learning');

      expect(await lastIsNow()).toBe(0);
    });

    it('o dia do evento é o do fuso', async () => {
      await text(['Cat.']);
      // 23h30 em Recife: ainda dia 8.
      await op({ kind: 'status', terms: ['cat'], status: 'known' }, '2027-01-09T02:30:00.000Z');
      expect((await words()).series[0]).toEqual({ day: '2027-01-08', known: 1 });
    });

    it('nada de outra conta entra, nem de tag de mesmo nome', async () => {
      await text(['Cat.'], 'a');
      const other = await createCardsUser(getDb());
      await text(['Cat dog.'], 'a', other);
      await status(['cat', 'dog'], 'known', '2027-01-05', other);

      expect(await words()).toEqual({ now: 0, percent: 0, series: [] });
      expect(await words('a')).toEqual({ now: 0, percent: 0, series: [] });
    });
  });

  describe('cards (C-06)', () => {
    const cards = async (tagName: string | null = null, userId = me) =>
      readCards(getDb(), userId, await readSettings(getDb(), userId), scope(tagName));
    const mine = () => getDb().select().from(card).where(eq(card.userId, me)).orderBy(card.id);

    async function answer(
      cardId: string,
      textId: string,
      rating: number,
      at: string,
      round: number | null = 1,
      undoneAt?: Date,
    ) {
      await getDb()
        .insert(cardReview)
        .values({
          id: newId(),
          userId: me,
          cardId,
          textId,
          kind: 'reading',
          rating,
          round,
          reviewedAt: new Date(at),
          undoneAt,
        });
    }

    it('maduros e acerto batem com os da tela Cards', async () => {
      const { textId } = await seedCards(getDb(), me, { audio: true });
      const [a, b, c, d, e, f] = (await mine()).map((item) => item.id) as [
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      await getDb().update(card).set({ scheduledDays: 21 }).where(eq(card.id, a));
      await getDb().update(card).set({ scheduledDays: 20 }).where(eq(card.id, b));
      await answer(a, textId, 2, '2027-01-09T12:00:00.000Z');
      // 00h30 de 10 em Recife: outro dia, outra primeira resposta.
      await answer(a, textId, 1, '2027-01-10T03:30:00.000Z', 2);
      await answer(b, textId, 3, '2027-01-09T12:00:00.000Z');
      await answer(c, textId, 4, '2027-01-09T12:00:00.000Z');
      await answer(d, textId, 1, '2027-01-09T12:00:00.000Z');
      await answer(d, textId, 3, '2027-01-09T13:00:00.000Z', 2);
      // Card novo e estudo livre não entram no acerto; o estudo livre também não é resposta.
      await answer(e, textId, 1, '2027-01-09T12:00:00.000Z', 0);
      await answer(e, textId, 1, '2027-01-09T12:10:00.000Z', 1);
      await answer(f, textId, 1, '2027-01-09T12:00:00.000Z', null);
      // Fora da janela de 30 dias da tela Cards.
      await answer(f, textId, 1, '2026-12-12T02:59:00.000Z');

      const found = await cards();
      expect(found).toMatchObject({ total: 6, mature: 1 });
      expect(found.days).toEqual([
        { day: '2026-12-11', answers: 1, firsts: 1, correct: 0 },
        { day: '2027-01-09', answers: 7, firsts: 4, correct: 3 },
        { day: '2027-01-10', answers: 1, firsts: 1, correct: 0 },
      ]);
      const recent = found.days.filter((row) => row.day >= '2026-12-12');
      const sum = (key: 'firsts' | 'correct') => recent.reduce((total, row) => total + row[key], 0);
      const stats = await readCardStats(getDb(), me, NOW);
      expect(retentionPercent(sum('correct'), sum('firsts'))).toBe(stats.retention);
      expect([found.total, found.mature]).toEqual([stats.total, stats.mature]);
    });

    it('4.5 C-02: a resposta desfeita não é resposta nem primeira do dia', async () => {
      const { textId } = await seedCards(getDb(), me, { audio: true });
      const [first] = await mine();
      await answer(first?.id ?? '', textId, 1, '2027-01-09T12:00:00.000Z', 1, NOW);
      await answer(first?.id ?? '', textId, 3, '2027-01-09T12:01:00.000Z');
      expect((await cards()).days).toEqual([{ day: '2027-01-09', answers: 1, firsts: 1, correct: 1 }]);
    });

    it('a resposta de um relógio adiantado, na virada, entra em hoje', async () => {
      const { textId } = await seedCards(getDb(), me, { audio: true });
      const [first] = await mine();
      // 00h02 de 11 em Recife.
      await answer(first?.id ?? '', textId, 3, '2027-01-11T03:02:00.000Z');
      expect((await cards()).days).toEqual([{ day: TODAY, answers: 1, firsts: 1, correct: 1 }]);
    });

    it('tipo desligado, arquivado e card apagado saem do acerto, e a resposta continua contada', async () => {
      const { textId } = await seedCards(getDb(), me, { audio: true });
      const [first] = await mine();
      await answer(first?.id ?? '', textId, 3, '2027-01-09T12:00:00.000Z');
      const day = { day: '2027-01-09', answers: 1, firsts: 1, correct: 1 };
      expect((await cards()).days).toEqual([day]);

      await saveSettings(
        getDb(),
        me,
        first?.kind === 'listening' ? { listeningCards: false } : { readingCards: false },
      );
      expect(await cards()).toEqual({ total: 3, mature: 0, days: [{ ...day, firsts: 0, correct: 0 }] });
      await saveSettings(getDb(), me, { listeningCards: true, readingCards: true });
      await archiveText(getDb(), me, textId);
      expect(await cards()).toEqual({ total: 0, mature: 0, days: [{ ...day, firsts: 0, correct: 0 }] });
      await getDb()
        .delete(card)
        .where(eq(card.id, first?.id ?? ''));
      expect((await cards()).days).toEqual([{ ...day, firsts: 0, correct: 0 }]);
    });

    it('com tag, só os cards e as respostas dos textos dela; de outra conta, nada', async () => {
      const tagged = await seedCards(getDb(), me, { audio: true });
      await tagText(getDb(), me, tagged.textId, ['a']);
      const [a] = await mine();
      const plain = await seedCards(getDb(), me);
      const [b] = (await mine()).filter((item) => item.id > (a?.id ?? '')).slice(-1);
      await answer(a?.id ?? '', tagged.textId, 3, '2027-01-09T12:00:00.000Z');
      await answer(b?.id ?? '', plain.textId, 1, '2027-01-08T12:00:00.000Z');

      expect(await cards('a')).toEqual({
        total: 6,
        mature: 0,
        days: [{ day: '2027-01-09', answers: 1, firsts: 1, correct: 1 }],
      });
      expect((await cards()).total).toBe(12);
      expect((await cards()).days).toHaveLength(2);

      const other = await createCardsUser(getDb());
      await seedCards(getDb(), other);
      expect((await cards(null, other)).days).toEqual([]);
      expect((await cards('a', other)).total).toBe(0);
    });
  });

  describe('textos mais ouvidos (C-06)', () => {
    async function hear(textId: string, at: string, times = 1, userId = me) {
      for (let index = 0; index < times; index += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
        await getDb()
          .insert(listen)
          .values({ id: newId(), userId, textId, phase: 'new', source: 'study', listenedAt: new Date(at) });
      }
    }
    const top = (tagName: string | null = null) => readTopTexts(getDb(), me, scope(tagName));
    const short = (rows: { textId: string; listens: number }[]) => rows.map((row) => [row.textId, row.listens]);

    it('conta por período com hoje dentro, empata pelo mais recente e inclui arquivado', async () => {
      const old = await text(['One.'], 'a');
      const recent = await text(['Two.']);
      const archived = await text(['Three.'], 'a2');
      // 7 dias com hoje começam em 04/01: 00h00 e 23h59 da véspera em Recife.
      await hear(old, '2027-01-04T02:59:00.000Z', 3);
      await hear(old, '2027-01-04T03:00:00.000Z');
      await hear(recent, '2027-01-09T12:00:00.000Z');
      await hear(archived, '2026-10-12T12:00:00.000Z', 5);
      await archiveText(getDb(), me, archived);

      const found = await top();
      expect(short(found['7d'])).toEqual([
        [recent, 1],
        [old, 1],
      ]);
      expect(short(found['30d'])).toEqual([
        [old, 4],
        [recent, 1],
      ]);
      // 90 dias começam em 13/10.
      expect(short(found['90d'])).toEqual(short(found['30d']));
      expect(short(found.tudo)).toEqual([
        [archived, 5],
        [old, 4],
        [recent, 1],
      ]);
      expect(found.tudo[0]).toMatchObject({ number: 3, title: 'Título', phase: 'new' });
      expect(short((await top('a')).tudo)).toEqual([[old, 4]]);
    });

    it('corta em sete e não vê escuta de outra conta', async () => {
      const ids: string[] = [];
      for (let index = 0; index < 8; index += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: um texto por vez
        const id = await text([`Text ${index}.`]);
        await hear(id, '2027-01-09T12:00:00.000Z', index + 1);
        ids.push(id);
      }
      const other = await createCardsUser(getDb());
      await hear(await text(['Theirs.'], undefined, other), '2027-01-09T12:00:00.000Z', 20, other);

      expect((await top()).tudo.map((row) => row.textId)).toEqual(ids.slice(1).reverse());
    });
  });
});
