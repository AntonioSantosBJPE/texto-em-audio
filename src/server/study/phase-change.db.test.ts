import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import type { SelfAssessment } from '@/domain/phase';
import type { Phase, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { phaseChange, textTable, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { archiveText, deleteText, listTexts, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { recordListen } from './listen';
import { type ChangePhaseInput, changePhase } from './phase-change';
import { readStudyText } from './study';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const NOW = new Date('2026-12-15T12:00:00.000Z');
const minutes = (value: number) => value * 60 * 1000;

describe('mudar de fase (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput = draft()) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const phaseOf = async (textId: string) =>
    (await getDb().select().from(textTable).where(eq(textTable.id, textId)))[0]?.phase;
  const setPhase = (textId: string, phase: Phase) =>
    getDb().update(textTable).set({ phase }).where(eq(textTable.id, textId));
  const rows = () => getDb().select().from(phaseChange);
  const input = (textId: string, overrides: Partial<ChangePhaseInput> = {}): ChangePhaseInput => ({
    id: newId(),
    textId,
    fromPhase: 'new',
    toPhase: 'unraveling',
    selfAssessment: null,
    changedAt: new Date(NOW.getTime() - 1000),
    ...overrides,
  });
  const move = (userId: string, value: ChangePhaseInput, now = NOW) => changePhase(getDb(), userId, value, now);

  describe('C-02: gravar a mudança', () => {
    it('grava o evento e muda a fase juntos, sem mexer na revisão do texto', async () => {
      const text = await save(me);
      const [before] = await getDb().select().from(textTable).where(eq(textTable.id, text.id));
      const value = input(text.id);
      expect(await move(me, value)).toEqual({ status: 'recorded' });
      expect(await phaseOf(text.id)).toBe('unraveling');
      const [row] = await rows();
      expect(row).toMatchObject({
        id: value.id,
        userId: me,
        textId: text.id,
        fromPhase: 'new',
        toPhase: 'unraveling',
        selfAssessment: null,
      });
      const [after] = await getDb().select().from(textTable).where(eq(textTable.id, text.id));
      expect(after?.revision).toBe(before?.revision);
      expect(after?.updatedAt).toEqual(before?.updatedAt);
    });

    it('guarda a avaliação e o horário do aparelho, e o recebimento é o do servidor', async () => {
      const text = await save(me);
      await setPhase(text.id, 'practicing');
      const changedAt = new Date(NOW.getTime() - minutes(30));
      await move(me, input(text.id, { fromPhase: 'practicing', toPhase: 'mastering', selfAssessment: 80, changedAt }));
      const [row] = await rows();
      expect(row?.selfAssessment).toBe(80);
      expect(row?.changedAt).toEqual(changedAt);
      expect(row?.receivedAt).toEqual(NOW);
    });

    it('o mesmo ID duas vezes não duplica, nem depois de a fase já ter mudado de novo', async () => {
      const text = await save(me);
      const first = input(text.id);
      expect(await move(me, first)).toEqual({ status: 'recorded' });
      expect(await move(me, first)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(1);
      await move(me, input(text.id, { fromPhase: 'unraveling', toPhase: 'practicing', selfAssessment: 60 }));
      // Resposta perdida reenviada tarde: continua gravada, não vira conflito.
      expect(await move(me, first)).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(2);
      expect(await phaseOf(text.id)).toBe('practicing');
    });

    it('fase de origem diferente da atual dá conflito com a fase atual e não grava nada', async () => {
      const text = await save(me);
      await setPhase(text.id, 'practicing');
      expect(
        await move(me, input(text.id, { fromPhase: 'unraveling', toPhase: 'mastering', selfAssessment: 80 })),
      ).toEqual({
        status: 'conflict',
        currentPhase: 'practicing',
      });
      expect(await rows()).toHaveLength(0);
      expect(await phaseOf(text.id)).toBe('practicing');
    });

    it('falha no evento desfaz a mudança da fase (atomicidade)', async () => {
      const text = await save(me);
      await setPhase(text.id, 'practicing');
      // O CHECK do banco recusa avaliação vazia fora de new → unraveling, depois de o `update` já ter rodado.
      await expect(
        move(me, input(text.id, { fromPhase: 'practicing', toPhase: 'mastering', selfAssessment: null })),
      ).rejects.toThrow();
      expect(await phaseOf(text.id)).toBe('practicing');
      expect(await rows()).toHaveLength(0);
    });

    it('texto de outra conta, inexistente ou id que não é UUID não gravam nem revelam nada', async () => {
      const theirs = await save(other);
      expect(await move(me, input(theirs.id))).toEqual({ status: 'not-found' });
      expect(await move(me, input(newId()))).toEqual({ status: 'not-found' });
      expect(await move(me, input('nao-e-uuid'))).toEqual({ status: 'not-found' });
      expect(await rows()).toHaveLength(0);
      expect(await phaseOf(theirs.id)).toBe('new');
    });

    it('ID já usado por outra conta não é reconhecido como reenvio nem grava', async () => {
      const mine = await save(me);
      const theirs = await save(other);
      const shared = newId();
      expect(await move(other, input(theirs.id, { id: shared }))).toEqual({ status: 'recorded' });
      expect(await move(me, input(mine.id, { id: shared }))).toEqual({ status: 'not-found' });
      expect(await phaseOf(mine.id)).toBe('new');
      expect(await rows()).toHaveLength(1);
    });

    it('ID já usado em outro texto da mesma conta não grava', async () => {
      const a = await save(me);
      const b = await save(me);
      const shared = newId();
      await move(me, input(a.id, { id: shared }));
      expect(await move(me, input(b.id, { id: shared }))).toEqual({ status: 'not-found' });
      expect(await phaseOf(b.id)).toBe('new');
    });

    it('horário além de 5 min no futuro é recusado e 4 min é aceito', async () => {
      const text = await save(me);
      const late = new Date(NOW.getTime() + LISTEN_FUTURE_TOLERANCE_MS + 1);
      expect(await move(me, input(text.id, { changedAt: late }))).toEqual({ status: 'rejected' });
      expect(await rows()).toHaveLength(0);
      expect(await phaseOf(text.id)).toBe('new');
      const ok = new Date(NOW.getTime() + minutes(4));
      expect(await move(me, input(text.id, { changedAt: ok }))).toEqual({ status: 'recorded' });
    });

    it('texto arquivado também muda de fase', async () => {
      const text = await save(me);
      await archiveText(getDb(), me, text.id);
      expect(await move(me, input(text.id))).toEqual({ status: 'recorded' });
      expect(await phaseOf(text.id)).toBe('unraveling');
    });
  });

  describe('C-02: os CHECKs da tabela', () => {
    async function insertRaw(textId: string, from: string, to: string, assessment: number | null) {
      await getDb().insert(phaseChange).values({
        id: newId(),
        userId: me,
        textId,
        fromPhase: from,
        toPhase: to,
        selfAssessment: assessment,
        changedAt: NOW,
      });
    }
    // Cada caso roda no próprio savepoint: o insert recusado aborta a transação, e sem isso os casos seguintes falhariam
    // por "transação abortada" mesmo com o CHECK removido. O nome da constraint prova qual CHECK recusou.
    async function violated(textId: string, from: string, to: string, assessment: number | null) {
      const client = getDb().$client;
      await client.query('savepoint check_case');
      try {
        await insertRaw(textId, from, to, assessment);
      } catch (error) {
        await client.query('rollback to savepoint check_case');
        const cause = error instanceof Error ? error.cause : undefined;
        return (cause as { constraint?: string } | undefined)?.constraint;
      }
      throw new Error('esperava o banco recusar');
    }
    it.each([
      ['fase de origem desconhecida', 'x', 'practicing', 60, 'phase_change_from_phase_check'],
      ['fase de destino desconhecida', 'practicing', 'x', 60, 'phase_change_to_phase_check'],
      ['mesma fase', 'practicing', 'practicing', 60, 'phase_change_different_check'],
      ['voltar a new', 'practicing', 'new', 60, 'phase_change_not_to_new_check'],
      ['avaliação fora de 60/80/95', 'practicing', 'mastering', 70, 'phase_change_self_assessment_check'],
      [
        'avaliação vazia fora de new para unraveling',
        'practicing',
        'mastering',
        null,
        'phase_change_assessment_rule_check',
      ],
      ['avaliação preenchida em new para unraveling', 'new', 'unraveling', 60, 'phase_change_assessment_rule_check'],
    ] as const)('recusa %s', async (_name, from, to, assessment, constraint) => {
      const text = await save(me);
      expect(await violated(text.id, from, to, assessment)).toBe(constraint);
    });
  });

  describe('C-03: apagar olha a mudança de fase', () => {
    it('só com mudança de fase recusa; sem nada apaga; com escuta e mudança também recusa', async () => {
      const moved = await save(me);
      const free = await save(me);
      const both = await save(me);
      await move(me, input(moved.id));
      await move(me, input(both.id));
      await recordListen(getDb(), me, {
        id: newId(),
        userId: me,
        textId: both.id,
        variantId: both.variants[0]?.id ?? '',
        listenedAt: new Date(Date.now() - 1000),
      });
      expect(await deleteText(getDb(), me, moved.id)).toEqual({ status: 'has_history' });
      expect(await deleteText(getDb(), me, both.id)).toEqual({ status: 'has_history' });
      expect(await deleteText(getDb(), me, free.id)).toEqual({ status: 'ok' });
      expect(await phaseOf(moved.id)).toBe('unraveling');
    });

    it('a lista marca hasHistory por escuta ou mudança de fase, e só do próprio texto', async () => {
      const moved = await save(me);
      const heard = await save(me);
      const free = await save(me);
      const theirs = await save(other);
      await move(me, input(moved.id));
      await move(other, input(theirs.id));
      await recordListen(getDb(), me, {
        id: newId(),
        userId: me,
        textId: heard.id,
        variantId: heard.variants[0]?.id ?? '',
        listenedAt: new Date(Date.now() - 1000),
      });
      const byId = new Map((await listTexts(getDb(), me)).map((item) => [item.id, item.hasHistory]));
      expect(byId.get(moved.id)).toBe(true);
      expect(byId.get(heard.id)).toBe(true);
      expect(byId.get(free.id)).toBe(false);
      expect(byId.has(theirs.id)).toBe(false);
    });
  });

  describe('C-08: a leitura do Detalhe', () => {
    async function study(textId: string) {
      const result = await readStudyText(getDb(), me, textId);
      if (result.status !== 'found') throw new Error('esperava o texto');
      return result.text;
    }

    it('sem mudanças: lista vazia e o cadastro vem na leitura', async () => {
      const text = await save(me);
      const read = await study(text.id);
      expect(read.phaseChanges).toEqual([]);
      expect(Date.parse(read.createdAt)).not.toBeNaN();
    });

    it('mais nova primeiro pela ordem de gravação, mesmo com o relógio do aparelho trocado', async () => {
      const text = await save(me);
      const firstId = newId();
      const secondId = newId();
      // A segunda mudança chega depois, mas o aparelho dela diz um horário mais antigo.
      await move(me, input(text.id, { id: firstId, changedAt: new Date(NOW.getTime() - 1000) }), NOW);
      await move(
        me,
        input(text.id, {
          id: secondId,
          fromPhase: 'unraveling',
          toPhase: 'practicing',
          selfAssessment: 60,
          changedAt: new Date(NOW.getTime() - minutes(60)),
        }),
        new Date(NOW.getTime() + 1000),
      );
      const read = await study(text.id);
      expect(read.phaseChanges.map((change) => [change.id, change.toPhase, change.selfAssessment])).toEqual([
        [secondId, 'practicing', 60],
        [firstId, 'unraveling', null],
      ]);
      expect(read.phaseChanges[1]?.changedAt).toBe(new Date(NOW.getTime() - 1000).toISOString());
    });

    it('mudança de outra conta não aparece', async () => {
      const mine = await save(me);
      const theirs = await save(other);
      await move(other, input(theirs.id));
      expect((await study(mine.id)).phaseChanges).toEqual([]);
    });

    it('as escutas por fase seguem a ordem das fases, só com as que têm escuta, com a fase de cada vez', async () => {
      const text = await save(me);
      const hear = async () =>
        recordListen(getDb(), me, {
          id: newId(),
          userId: me,
          textId: text.id,
          variantId: text.variants[0]?.id ?? '',
          listenedAt: new Date(Date.now() - 1000),
        });
      await setPhase(text.id, 'mastering');
      await hear();
      await setPhase(text.id, 'unraveling');
      await hear();
      await hear();
      const read = await study(text.id);
      expect(read.listens).toEqual({
        total: 3,
        byPhase: [
          { phase: 'unraveling', count: 2 },
          { phase: 'mastering', count: 1 },
        ],
      });
    });

    it('avaliação guardada volta como 60, 80 ou 95', async () => {
      const text = await save(me);
      await setPhase(text.id, 'mastering');
      const assessment: SelfAssessment = 95;
      await move(me, input(text.id, { fromPhase: 'mastering', toPhase: 'done', selfAssessment: assessment }));
      expect((await study(text.id)).phaseChanges[0]?.selfAssessment).toBe(95);
    });
  });

  describe('4.2, C-10: "Novo" para "Praticando" grava as duas passagens', () => {
    const through = (textId: string, overrides: Partial<ChangePhaseInput> = {}) =>
      input(textId, { toPhase: 'practicing', selfAssessment: 80, unraveling: { id: newId() }, ...overrides });
    const history = async (textId: string) => {
      const found = await readStudyText(getDb(), me, textId);
      if (found.status !== 'found') throw new Error('esperava o texto');
      return found.text.phaseChanges.map((c) => [c.fromPhase, c.toPhase, c.selfAssessment]);
    };
    const both = [
      ['unraveling', 'practicing', 80],
      ['new', 'unraveling', null],
    ];

    it('muda a fase e grava as duas, com a avaliação na segunda, na ordem mesmo com os IDs ao contrário', async () => {
      const text = await save(me);
      // O ID da primeira passagem nasce depois do da segunda: a ordem não pode vir dele.
      const id = newId();
      expect(await move(me, through(text.id, { id }))).toEqual({ status: 'recorded' });
      expect(await phaseOf(text.id)).toBe('practicing');
      expect(await history(text.id)).toEqual(both);
    });

    it('reenvio não duplica', async () => {
      const text = await save(me);
      const value = through(text.id);
      await move(me, value);
      expect(await move(me, value, new Date(NOW.getTime() + minutes(1)))).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(2);
    });

    it('a fase já mudou: conflito, sem gravar nenhuma', async () => {
      const text = await save(me);
      await setPhase(text.id, 'unraveling');
      expect(await move(me, through(text.id))).toEqual({ status: 'conflict', currentPhase: 'unraveling' });
      expect(await rows()).toHaveLength(0);
    });

    it.each(['primeira', 'segunda'] as const)('ID da %s passagem já usado: nada fica pela metade', async (which) => {
      const theirs = await save(other);
      const used = input(theirs.id);
      await move(other, used);
      const text = await save(me);
      const value = through(text.id, which === 'primeira' ? { unraveling: { id: used.id } } : { id: used.id });
      expect(await move(me, value)).toEqual({ status: 'not-found' });
      expect(await phaseOf(text.id)).toBe('new');
      expect(await rows()).toHaveLength(1);
    });
  });
});
