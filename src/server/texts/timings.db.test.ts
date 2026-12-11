import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextDocument, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { uploadAudio } from '../audio/audio.fixtures';
import { sentence, textTable, user } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { createMemoryStorage } from '../storage/memory-storage';
import { readText, saveText } from './texts';
import { asInput, draft } from './texts.fixtures';

// O áudio das fixtures dura 8 300 ms.
const DURATION = 8300;

describe('tempos das frases (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = newId();
    await getDb()
      .insert(user)
      .values({ id: me, name: 'eu', email: `eu-${me}@exemplo.com` });
  });

  async function save(input: TextInput) {
    const result = await saveText(getDb(), me, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result;
  }

  // Texto de três frases com áudio na primeira variante, ainda sem tempos.
  async function withAudio() {
    const created = (await save(draft())).text;
    const variantId = created.variants[0]?.id ?? '';
    const { audioFileId } = await uploadAudio(getDb(), createMemoryStorage(), me, variantId);
    const text = await readText(getDb(), me, created.id);
    if (!text) throw new Error('texto sumiu');
    return { text, variantId, audioFileId };
  }

  type Times = [number | null, number | null][];
  const timed = (doc: TextDocument, audioFileId: string | null, times: Times, overrides: Partial<TextInput> = {}) => {
    const input = asInput(doc, overrides);
    const [variant] = input.variants;
    if (!variant) throw new Error('sem variante');
    variant.audioFileId = audioFileId;
    variant.sentences = variant.sentences.map((item, index) => ({
      ...item,
      startMs: times[index]?.[0] ?? null,
      endMs: times[index]?.[1] ?? null,
    }));
    return input;
  };
  const timesOf = (doc: TextDocument) => doc.variants[0]?.sentences.map((s) => [s.startMs, s.endMs]);
  const GOOD: Times = [
    [0, 1000],
    [1000, 3000],
    [3000, DURATION],
  ];

  describe('C-03: salvar e ler', () => {
    it('devolve os tempos e o áudio, e a leitura dá o mesmo', async () => {
      const { text, audioFileId } = await withAudio();
      const result = await save(timed(text, audioFileId, GOOD));
      expect(timesOf(result.text)).toEqual(GOOD);
      expect(result.text.variants[0]?.audioFileId).toBe(audioFileId);
      expect(result.timingsDiscarded).toEqual([]);
      expect(await readText(getDb(), me, text.id)).toEqual(result.text);
    });

    it('marcação pela metade: as frases sem tempo ficam sem', async () => {
      const { text, audioFileId } = await withAudio();
      const half: Times = [
        [0, 1000],
        [null, null],
        [null, null],
      ];
      expect(timesOf((await save(timed(text, audioFileId, half))).text)).toEqual(half);
    });

    it('mudar só um tempo sobe a versão e a versão antiga é recusada', async () => {
      const { text, audioFileId } = await withAudio();
      const first = (await save(timed(text, audioFileId, GOOD))).text;
      const moved: Times = [
        [0, 1100],
        [1100, 3000],
        [3000, DURATION],
      ];
      const second = (await save(timed(first, audioFileId, moved))).text;
      expect(second.revision).toBe(first.revision + 1);
      expect(timesOf(second)).toEqual(moved);
      // Quem ainda tem a versão anterior e outro tempo não sobrescreve.
      expect(await saveText(getDb(), me, timed(first, audioFileId, GOOD, { title: first.title }))).toEqual({
        status: 'conflict',
        currentRevision: second.revision,
      });
      expect(timesOf((await readText(getDb(), me, text.id)) as TextDocument)).toEqual(moved);
    });

    it('reenviar a versão antiga com o mesmo conteúdo, tempos incluídos, responde como salvo', async () => {
      const { text, audioFileId } = await withAudio();
      const first = (await save(timed(text, audioFileId, GOOD))).text;
      const again = await saveText(getDb(), me, timed(text, audioFileId, GOOD));
      expect(again).toEqual({ status: 'saved', text: first, timingsDiscarded: [] });
    });

    it('texto anterior à marcação abre sem tempos', async () => {
      const { text } = await withAudio();
      const [row] = await getDb()
        .select()
        .from(sentence)
        .where(eq(sentence.id, text.variants[0]?.sentences[0]?.id ?? ''));
      expect(row).toMatchObject({ startMs: null, endMs: null });
      expect(timesOf(text)).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ]);
    });
  });

  describe('C-04: tempo inválido é recusado sem gravar nada', () => {
    async function refused(build: (ctx: Awaited<ReturnType<typeof withAudio>>) => TextInput) {
      const ctx = await withAudio();
      const before = (await readText(getDb(), me, ctx.text.id)) as TextDocument;
      // O título muda junto: se algo fosse gravado, apareceria.
      const result = await saveText(getDb(), me, { ...build(ctx), title: 'Outro título' });
      expect(result).toEqual({ status: 'invalid' });
      expect(await readText(getDb(), me, ctx.text.id)).toEqual(before);
    }

    it('tempo pela metade', () =>
      refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [0, null],
          [null, null],
          [null, null],
        ]),
      ));
    it('fim antes do início, igual a ele e início negativo', async () => {
      await refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [500, 400],
          [null, null],
          [null, null],
        ]),
      );
      await refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [500, 500],
          [null, null],
          [null, null],
        ]),
      );
      await refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [-1, 400],
          [null, null],
          [null, null],
        ]),
      );
    });
    it('frases sobrepostas', () =>
      refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [0, 1000],
          [999, 2000],
          [null, null],
        ]),
      ));
    it('além da duração do áudio', () =>
      refused(({ text, audioFileId }) =>
        timed(text, audioFileId, [
          [0, 1000],
          [1000, 2000],
          [2000, DURATION + 1],
        ]),
      ));
    it('em variante sem áudio', async () => {
      const created = (await save(draft())).text;
      await refused(() => timed(created, null, GOOD));
      await refused(() => timed(created, newId(), GOOD));
    });
    it('em variante nova, que ainda não tem áudio', () =>
      refused(({ text, audioFileId }) => {
        const input = timed(text, audioFileId, GOOD);
        const [first] = input.variants;
        if (!first) throw new Error('sem variante');
        const { id: _id, ...fresh } = first;
        return { ...input, variants: [fresh] };
      }));

    it.each([
      ['só o início', { startMs: 5, endMs: null }],
      ['só o fim', { startMs: null, endMs: 5 }],
      ['fim antes do início', { startMs: 500, endMs: 400 }],
      ['início negativo', { startMs: -1, endMs: 5 }],
    ])('o banco recusa %s mesmo sem passar pelo app', async (_name, values) => {
      const { text } = await withAudio();
      const id = text.variants[0]?.sentences[0]?.id ?? '';
      await expect(getDb().update(sentence).set(values).where(eq(sentence.id, id))).rejects.toThrow();
    });
  });

  it('a revisão do texto não sobe quando o salvamento é recusado', async () => {
    const { text, audioFileId } = await withAudio();
    await saveText(
      getDb(),
      me,
      timed(text, audioFileId, [
        [0, null],
        [null, null],
        [null, null],
      ]),
    );
    const [row] = await getDb().select().from(textTable).where(eq(textTable.id, text.id));
    expect(row?.revision).toBe(text.revision);
  });
});
