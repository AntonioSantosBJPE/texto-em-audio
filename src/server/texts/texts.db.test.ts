import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SentenceDraft } from '@/domain/sentences';
import type { TextDocument, TextInput, VariantDraft } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { listen, sentence, studySession, tag, textTable, textTag, textVariant, user, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { listTexts, listUserTags, readNewTextData, readText, readTextForEdit, saveText } from './texts';
import { asInput, draft } from './texts.fixtures';

// Borda: o gerador de ID, para forçar uma falha no meio da gravação.
const ids = vi.hoisted(() => ({ failAfter: undefined as number | undefined, calls: 0 }));
vi.mock('@/shared/lib/id', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/shared/lib/id')>();
  return {
    ...original,
    newId: () => {
      ids.calls++;
      if (ids.failAfter !== undefined && ids.calls > ids.failAfter) throw new Error('falha forçada');
      return original.newId();
    },
  };
});

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('textos (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    ids.failAfter = undefined;
    ids.calls = 0;
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput): Promise<TextDocument> {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }

  describe('C-05: salvar e ler', () => {
    it('devolve o documento gravado e a leitura dá o mesmo, na mesma ordem', async () => {
      const input = draft({
        title: 'Oliver',
        sourceUrl: 'https://exemplo.com/a',
        notes: 'nota',
        tags: ['zebra', 'abelha', 'meio'],
        variants: [
          {
            label: 'B',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              { original: 'B1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
            ],
          },
          {
            label: 'A',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              { original: 'A1.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
              { original: 'A2.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
            ],
          },
        ],
      });
      const saved = await save(me, input);
      expect(saved).toMatchObject({ id: input.id, number: 1, revision: 1, phase: 'new', title: 'Oliver' });
      expect(saved.tags).toEqual(['zebra', 'abelha', 'meio']);
      expect(saved.variants.map((v) => [v.label, v.sentences.map((s) => s.original)])).toEqual([
        ['B', ['B1.']],
        ['A', ['A1.', 'A2.']],
      ]);
      expect(saved.variants[1]?.sentences.map((s) => s.endsParagraph)).toEqual([false, true]);
      expect(await readText(getDb(), me, input.id)).toEqual(saved);
    });

    it('salvar de novo mantém IDs mantidos e corrigidos, cria os novos e apaga os que saíram', async () => {
      const first = await save(me, draft());
      const [one, two, three] = first.variants[0]?.sentences ?? [];
      const second = await save(
        me,
        asInput(first, {
          variants: [
            {
              id: first.variants[0]?.id,
              label: '',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                {
                  id: one?.id,
                  original: 'One, corrected.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                { original: 'Brand new.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                {
                  id: three?.id,
                  original: three?.original ?? '',
                  endsParagraph: true,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
              ],
            },
          ],
        }),
      );
      const result = second.variants[0]?.sentences ?? [];
      expect(second.revision).toBe(2);
      expect(result.map((s) => s.original)).toEqual(['One, corrected.', 'Brand new.', 'Three.']);
      expect(result[0]?.id).toBe(one?.id);
      expect(result[2]?.id).toBe(three?.id);
      expect([one?.id, three?.id]).not.toContain(result[1]?.id);
      expect(result.map((s) => s.id)).not.toContain(two?.id);
      expect(await getDb().select().from(sentence)).toHaveLength(3);
      expect(await readText(getDb(), me, first.id)).toEqual(second);
    });

    it('frase movida de posição mantém o ID; variantes mantêm ID e a ordem do array', async () => {
      const first = await save(
        me,
        draft({
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'A1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            {
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'B1.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                { original: 'B2.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      const [a, b] = first.variants;
      const second = await save(
        me,
        asInput(first, {
          variants: [
            {
              id: b?.id,
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [...(b?.sentences ?? [])].reverse(),
            },
            { id: a?.id, label: 'A', audioFileId: null, fullTranslation: '', sentences: a?.sentences ?? [] },
          ],
        }),
      );
      expect(second.variants.map((v) => v.id)).toEqual([b?.id, a?.id]);
      expect(second.variants[0]?.sentences).toEqual([...(b?.sentences ?? [])].reverse());
      expect(second.variants[1]?.sentences).toEqual(a?.sentences);
    });

    it('variante tirada do documento é apagada com as frases dela', async () => {
      const first = await save(
        me,
        draft({
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'A1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            {
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'B1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      const second = await save(
        me,
        asInput(first, {
          variants: [
            asInput(first).variants[1] ?? { audioFileId: null, label: '', fullTranslation: '', sentences: [] },
          ],
        }),
      );
      expect(second.variants.map((v) => v.label)).toEqual(['B']);
      expect(await getDb().select().from(textVariant)).toHaveLength(1);
      expect(await getDb().select().from(sentence)).toHaveLength(1);
    });

    it('ID de frase de outra variante do mesmo texto, repetido ou desconhecido conta como novo', async () => {
      const first = await save(
        me,
        draft({
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'A1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            {
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'B1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      const a1 = first.variants[0]?.sentences[0];
      const b1 = first.variants[1]?.sentences[0];
      const second = await save(
        me,
        asInput(first, {
          variants: [
            {
              id: first.variants[0]?.id,
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                {
                  id: a1?.id,
                  original: 'A1.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                {
                  id: a1?.id,
                  original: 'A1 de novo.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                {
                  id: b1?.id,
                  original: 'Roubada de B.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                {
                  id: newId(),
                  original: 'Inventada.',
                  endsParagraph: true,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
              ],
            },
            {
              id: first.variants[1]?.id,
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                {
                  id: b1?.id,
                  original: 'B1.',
                  endsParagraph: true,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
              ],
            },
          ],
        }),
      );
      const a = second.variants[0]?.sentences ?? [];
      expect(a[0]?.id).toBe(a1?.id);
      expect(new Set(a.map((s) => s.id)).size).toBe(4);
      expect(a.slice(1).map((s) => s.id)).not.toContain(a1?.id);
      expect(a.map((s) => s.id)).not.toContain(b1?.id);
      expect(second.variants[1]?.sentences[0]?.id).toBe(b1?.id);
    });

    it('variante copiada para uma nova pelas frases da outra gera frases novas', async () => {
      const first = await save(me, draft());
      const source = first.variants[0];
      const second = await save(
        me,
        asInput(first, {
          variants: [
            ...asInput(first).variants,
            {
              label: 'Cópia',
              audioFileId: null,
              fullTranslation: '',
              sentences: (source?.sentences ?? []).map((s) => ({ ...s })),
            },
          ],
        }),
      );
      const original = second.variants[0]?.sentences.map((s) => s.id);
      const copy = second.variants[1]?.sentences.map((s) => s.id);
      expect(copy).toHaveLength(3);
      expect(original).toEqual(source?.sentences.map((s) => s.id));
      expect(copy?.filter((id) => original?.includes(id))).toEqual([]);
    });

    it('a fase não muda ao salvar', async () => {
      const first = await save(me, draft());
      await getDb().update(textTable).set({ phase: 'practicing' }).where(eq(textTable.id, first.id));
      const second = await save(me, asInput(first, { title: 'Novo título' }));
      expect(second).toMatchObject({ phase: 'practicing', title: 'Novo título', number: 1 });
    });
  });

  describe('C-06: erro no meio da gravação desfaz tudo', () => {
    it('texto novo: nada fica gravado', async () => {
      const input = draft({ tags: ['a', 'b'] });
      ids.calls = 0;
      ids.failAfter = 4; // variante + 3 frases passam; a primeira tag falha
      await expect(saveText(getDb(), me, input)).rejects.toThrow('falha forçada');
      expect(await getDb().select().from(textTable)).toEqual([]);
      expect(await getDb().select().from(textVariant)).toEqual([]);
      expect(await getDb().select().from(sentence)).toEqual([]);
      expect(await getDb().select().from(tag)).toEqual([]);
    });

    it('texto existente: continua como estava', async () => {
      const first = await save(me, draft({ tags: ['a'] }));
      const changed = asInput(first, {
        title: 'Mudou',
        tags: ['b'],
        variants: [
          {
            label: '',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              { original: 'X.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              { original: 'Y.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              { original: 'Z.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
            ],
          },
        ],
      });
      ids.calls = 0;
      ids.failAfter = 3; // as 3 frases novas passam; a tag nova falha, depois de apagar e regravar o resto
      await expect(saveText(getDb(), me, changed)).rejects.toThrow('falha forçada');
      expect(await readText(getDb(), me, first.id)).toEqual(first);
    });
  });

  describe('traduções e notas', () => {
    const translated = () =>
      draft({
        variants: [
          {
            label: 'V',
            audioFileId: null,
            fullTranslation: 'Um. Dois.\n\nTrês.',
            sentences: [
              {
                original: 'One.',
                endsParagraph: false,
                translation: 'Um.',
                note: 'primeira\nnota',
                startMs: null,
                endMs: null,
              },
              { original: 'Two.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              { original: 'Three.', endsParagraph: true, translation: 'Três.', note: '', startMs: null, endMs: null },
            ],
          },
        ],
      });

    it('C-03: salvar devolve e ler dá os campos novos', async () => {
      const saved = await save(me, translated());
      const variant = saved.variants[0];
      expect(variant?.fullTranslation).toBe('Um. Dois.\n\nTrês.');
      expect(variant?.sentences.map((s) => [s.translation, s.note])).toEqual([
        ['Um.', 'primeira\nnota'],
        ['', ''],
        ['Três.', ''],
      ]);
      expect(await readText(getDb(), me, saved.id)).toEqual(saved);
    });

    it('C-03: texto de antes da migração abre com os campos vazios', async () => {
      const saved = await save(me, draft());
      // Linhas como a migração as deixa: as colunas novas recebem o padrão ''.
      await getDb().execute(sql`update sentence set translation = default, note = default`);
      await getDb().execute(sql`update text_variant set full_translation = default`);
      const read = await readText(getDb(), me, saved.id);
      expect(read?.variants[0]?.fullTranslation).toBe('');
      expect(read?.variants[0]?.sentences.map((s) => [s.translation, s.note])).toEqual([
        ['', ''],
        ['', ''],
        ['', ''],
      ]);
    });

    it('C-03: a migração dá o padrão vazio às colunas novas', async () => {
      const rows = await getDb().execute<{ column_name: string; column_default: string; is_nullable: string }>(sql`
        select column_name, column_default, is_nullable from information_schema.columns
        where (table_name = 'sentence' and column_name in ('translation', 'note'))
           or (table_name = 'text_variant' and column_name = 'full_translation')
        order by column_name`);
      expect(rows.rows).toEqual([
        { column_name: 'full_translation', column_default: "''::text", is_nullable: 'NO' },
        { column_name: 'note', column_default: "''::text", is_nullable: 'NO' },
        { column_name: 'translation', column_default: "''::text", is_nullable: 'NO' },
      ]);
    });

    it('C-04: mudar só um desses campos sobe a revisão e grava', async () => {
      const first = await save(me, translated());
      const edits: [string, (v: VariantDraft) => VariantDraft][] = [
        ['full', (v) => ({ ...v, fullTranslation: 'Nova.' })],
        [
          'translation',
          (v) => ({ ...v, sentences: v.sentences.map((s, i) => (i === 1 ? { ...s, translation: 'Dois.' } : s)) }),
        ],
        ['note', (v) => ({ ...v, sentences: v.sentences.map((s, i) => (i === 2 ? { ...s, note: 'n' } : s)) })],
      ];
      const current = await edits.reduce(async (previous, [, edit]) => {
        const input = asInput(await previous);
        return save(me, { ...input, variants: input.variants.map(edit) });
      }, Promise.resolve(first));
      expect(current.revision).toBe(first.revision + 3);
      expect(current.variants[0]?.fullTranslation).toBe('Nova.');
      expect(current.variants[0]?.sentences.map((s) => [s.translation, s.note])).toEqual([
        ['Um.', 'primeira\nnota'],
        ['Dois.', ''],
        ['Três.', 'n'],
      ]);
    });

    it('C-04: versão antiga com só a tradução diferente é recusada; igual responde como salvo', async () => {
      const first = await save(me, translated());
      const input = asInput(first);
      const stale = {
        ...input,
        revision: 0,
        variants: input.variants.map((v) => ({ ...v, fullTranslation: 'Outra.' })),
      };
      expect(await saveText(getDb(), me, stale)).toEqual({ status: 'conflict', currentRevision: 1 });
      expect(await saveText(getDb(), me, { ...input, revision: 0 })).toEqual({
        status: 'saved',
        text: first,
        timingsDiscarded: [],
      });
    });
  });

  describe('C-08: versão', () => {
    it('versão antiga com conteúdo diferente é recusada e não altera nada', async () => {
      const first = await save(me, draft());
      await save(me, asInput(first, { title: 'Da aba 1' }));
      const stale = await saveText(getDb(), me, asInput(first, { title: 'Da aba 2' }));
      expect(stale).toEqual({ status: 'conflict', currentRevision: 2 });
      const current = await readText(getDb(), me, first.id);
      expect(current).toMatchObject({ title: 'Da aba 1', revision: 2 });
    });

    it('versão futura também é recusada', async () => {
      const first = await save(me, draft());
      expect(await saveText(getDb(), me, asInput(first, { revision: 9, title: 'X' }))).toEqual({
        status: 'conflict',
        currentRevision: 1,
      });
    });

    it('versão antiga com conteúdo igual ao gravado responde como salvo, sem subir a versão', async () => {
      const input = draft({ tags: ['a'] });
      const first = await save(me, input);
      const again = await saveText(getDb(), me, input); // reenvio da mesma criação (revisão 0, frases sem ID)
      expect(again).toEqual({ status: 'saved', text: first, timingsDiscarded: [] });
      expect(await getDb().select().from(textTable)).toHaveLength(1);
      expect(await getDb().select().from(sentence)).toHaveLength(3);
    });

    describe('versão antiga com conteúdo quase igual', () => {
      const variantsOf = (doc: TextDocument) => asInput(doc).variants;
      const withVariantEdit = (doc: TextDocument, edit: (v: VariantDraft) => VariantDraft) => variantsOf(doc).map(edit);
      const withSentenceEdit = (doc: TextDocument, edit: (s: SentenceDraft, index: number) => SentenceDraft) =>
        variantsOf(doc).map((v) => ({ ...v, sentences: v.sentences.map(edit) }));
      const changes: [string, (doc: TextDocument) => Partial<TextInput>][] = [
        ['sourceUrl', () => ({ sourceUrl: 'https://exemplo.com/outra' })],
        ['language', () => ({ language: 'es' })],
        ['translationLanguage', () => ({ translationLanguage: 'fr' })],
        ['notes', () => ({ notes: 'outra nota' })],
        ['tags', () => ({ tags: ['a', 'c'] })],
        ['tags (ordem)', () => ({ tags: ['b', 'a'] })],
        [
          'endsParagraph',
          (doc) => ({
            variants: variantsOf(doc).map((v) => ({
              ...v,
              sentences: v.sentences.map((s, i) => (i === 0 ? { ...s, endsParagraph: !s.endsParagraph } : s)),
            })),
          }),
        ],
        ['label da variante', (doc) => ({ variants: variantsOf(doc).map((v) => ({ ...v, label: 'Outra' })) })],
        [
          'texto da frase',
          (doc) => ({
            variants: variantsOf(doc).map((v) => ({
              ...v,
              sentences: v.sentences.map((s, i) => (i === 1 ? { ...s, original: 'Changed.' } : s)),
            })),
          }),
        ],
        [
          'tradução completa',
          (doc) => ({ variants: withVariantEdit(doc, (v) => ({ ...v, fullTranslation: 'Outra.' })) }),
        ],
        [
          'tradução da frase',
          (doc) => ({ variants: withSentenceEdit(doc, (s, i) => (i === 1 ? { ...s, translation: 'Dois.' } : s)) }),
        ],
        [
          'nota da frase',
          (doc) => ({ variants: withSentenceEdit(doc, (s, i) => (i === 1 ? { ...s, note: 'uma nota' } : s)) }),
        ],
        [
          'ordem das frases',
          (doc) => ({ variants: variantsOf(doc).map((v) => ({ ...v, sentences: [...v.sentences].reverse() })) }),
        ],
      ];

      it.each(changes)('só %s diferente é recusada e nada muda', async (_name, change) => {
        const first = await save(
          me,
          draft({
            sourceUrl: 'https://exemplo.com/a',
            notes: 'nota',
            tags: ['a', 'b'],
            variants: [
              {
                label: 'V',
                audioFileId: null,
                fullTranslation: '',
                sentences: [
                  { original: 'One.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                  { original: 'Two.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
                  { original: 'Three.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
                ],
              },
            ],
          }),
        );
        const stale = asInput(first, { revision: 0, ...change(first) });
        expect(await saveText(getDb(), me, stale)).toEqual({ status: 'conflict', currentRevision: 1 });
        expect(await readText(getDb(), me, first.id)).toEqual(first);
      });

      it('o mesmo conteúdo com versão antiga responde como salvo (controle)', async () => {
        const first = await save(me, draft({ tags: ['a', 'b'] }));
        expect(await saveText(getDb(), me, asInput(first, { revision: 0 }))).toEqual({
          status: 'saved',
          text: first,
          timingsDiscarded: [],
        });
      });
    });

    it('texto que não existe com versão acima de 0 responde não encontrado', async () => {
      expect(await saveText(getDb(), me, draft({ revision: 3 }))).toEqual({ status: 'not-found' });
      expect(await getDb().select().from(textTable)).toEqual([]);
    });
  });

  describe('C-09: isolamento entre usuários', () => {
    it('não lê, não lista e não altera texto de outro; ID alheio responde como inexistente', async () => {
      const mine = await save(me, draft({ tags: ['segredo'] }));
      expect(await readText(getDb(), other, mine.id)).toBeNull();
      expect(await listTexts(getDb(), other)).toEqual([]);
      expect(await listUserTags(getDb(), other)).toEqual([]);

      const hijack = await saveText(getDb(), other, asInput(mine, { title: 'Invadido', tags: ['x'] }));
      expect(hijack).toEqual({ status: 'not-found' });
      expect(await saveText(getDb(), other, asInput(mine, { revision: 0, title: 'Invadido' }))).toEqual({
        status: 'not-found',
      });
      expect(await readText(getDb(), me, mine.id)).toEqual(mine);
      expect(await listUserTags(getDb(), me)).toEqual(['segredo']);
      expect(await listUserTags(getDb(), other)).toEqual([]);
    });

    it('IDs de variante e frase de outro usuário contam como novos e nada vaza', async () => {
      const theirs = await save(other, draft({ title: 'Do outro' }));
      const foreignVariant = theirs.variants[0];
      const mine = await save(
        me,
        draft({
          variants: [
            {
              id: foreignVariant?.id,
              label: 'minha',
              audioFileId: null,
              fullTranslation: '',
              sentences: (foreignVariant?.sentences ?? []).map((s) => ({ ...s, original: `minha ${s.original}` })),
            },
          ],
        }),
      );
      expect(mine.variants[0]?.id).not.toBe(foreignVariant?.id);
      expect(mine.variants[0]?.sentences.map((s) => s.id)).not.toContain(foreignVariant?.sentences[0]?.id);
      expect(await readText(getDb(), other, theirs.id)).toEqual(theirs);
    });

    it('cada usuário tem a sua numeração e as suas tags de mesmo nome', async () => {
      const a = await save(me, draft({ tags: ['comum'] }));
      const b = await save(other, draft({ tags: ['comum'] }));
      expect([a.number, b.number]).toEqual([1, 1]);
      expect(await getDb().select().from(tag)).toHaveLength(2);
    });
  });

  describe('numeração', () => {
    it('é sequencial por usuário e não muda ao salvar de novo', async () => {
      const first = await save(me, draft());
      const second = await save(me, draft());
      const edited = await save(me, asInput(first, { title: 'Outro' }));
      expect([first.number, second.number, edited.number]).toEqual([1, 2, 1]);
    });
  });

  describe('C-10: tags', () => {
    const names = async () => (await getDb().select().from(tag)).map((row) => row.name).sort();

    it('tag sem texto some ao salvar; a usada em outro texto fica', async () => {
      const first = await save(me, draft({ tags: ['so-aqui', 'comum'] }));
      await save(me, draft({ tags: ['comum'] }));
      await save(me, asInput(first, { tags: [] }));
      expect(await names()).toEqual(['comum']);
      expect(await readText(getDb(), me, first.id)).toMatchObject({ tags: [] });
    });

    it('trocar a tag mantém uma só linha por nome e a ordem pedida', async () => {
      const first = await save(me, draft({ tags: ['a', 'b'] }));
      const second = await save(me, asInput(first, { tags: ['c', 'a'] }));
      expect(second.tags).toEqual(['c', 'a']);
      expect(await names()).toEqual(['a', 'c']);
      expect(await getDb().select().from(textTag)).toHaveLength(2);
    });

    it('tag de outro usuário não é tocada ao apagar a minha órfã', async () => {
      await save(other, draft({ tags: ['igual'] }));
      const mine = await save(me, draft({ tags: ['igual'] }));
      await save(me, asInput(mine, { tags: [] }));
      expect(await listUserTags(getDb(), other)).toEqual(['igual']);
      expect(await listUserTags(getDb(), me)).toEqual([]);
    });

    it('lista as tags do usuário em ordem alfabética', async () => {
      await save(me, draft({ tags: ['z', 'a', 'm'] }));
      expect(await listUserTags(getDb(), me)).toEqual(['a', 'm', 'z']);
    });
  });

  describe('lista', () => {
    it('mais recente primeiro, com tags, fase e frases da primeira variante', async () => {
      const first = await save(me, draft({ title: 'Primeiro', tags: ['x', 'y'] }));
      await save(
        me,
        draft({
          title: 'Segundo',
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'A1.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            {
              label: 'B',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'B1.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                { original: 'B2.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      await save(other, draft({ title: 'Alheio' }));
      await getDb().update(textTable).set({ phase: 'mastering' }).where(eq(textTable.id, first.id));
      expect(
        (await listTexts(getDb(), me)).map(({ title, number, phase, tags, sentenceCount }) => ({
          title,
          number,
          phase,
          tags,
          sentenceCount,
        })),
      ).toEqual([
        { title: 'Segundo', number: 2, phase: 'new', tags: [], sentenceCount: 1 },
        { title: 'Primeiro', number: 1, phase: 'mastering', tags: ['x', 'y'], sentenceCount: 3 },
      ]);
    });

    it('traz arquivado, incompleto e data de cadastro, sem frases no payload', async () => {
      const complete = await save(me, draft({ title: 'Completo' }));
      const incomplete = await save(
        me,
        draft({
          title: 'Incompleto',
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'x', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            { label: 'B', audioFileId: null, fullTranslation: '', sentences: [] },
          ],
        }),
      );
      await getDb().update(textTable).set({ archivedAt: new Date() }).where(eq(textTable.id, complete.id));
      const list = await listTexts(getDb(), me);
      expect(list.map((t) => [t.title, t.incompleteReason, t.archived])).toEqual([
        ['Incompleto', 'sentences', false],
        // Tem frases, mas ainda sem áudio.
        ['Completo', 'audio', true],
      ]);
      expect(list[0]).toMatchObject({ id: incomplete.id, sentenceCount: 1 });
      expect(Date.parse(list[0]?.createdAt ?? '')).not.toBeNaN();
      expect(Object.keys(list[0] ?? {}).sort()).toEqual(
        [
          'archived',
          'createdAt',
          'hasHistory',
          'id',
          'incompleteReason',
          'lastListenAt',
          'lastStudiedAt',
          'listens',
          'number',
          'phase',
          'sentenceCount',
          'tags',
          'title',
        ].sort(),
      );
    });

    describe('lastStudiedAt: o maior entre a última escuta e o fim da última sessão', () => {
      const listenAt = (textId: string, at: string) =>
        getDb()
          .insert(listen)
          .values({ id: newId(), userId: me, textId, phase: 'new', source: 'study', listenedAt: new Date(at) });
      const sessionEnding = (textId: string, endedAt: string, userId = me) =>
        getDb()
          .insert(studySession)
          .values({
            id: newId(),
            userId,
            textId,
            mode: 'unravel',
            startedAt: new Date('2026-12-01T00:00:00.000Z'),
            endedAt: new Date(endedAt),
            activeSeconds: 30,
          });

      it('sem escuta nem sessão é nulo', async () => {
        await save(me, draft());
        expect(await listTexts(getDb(), me)).toMatchObject([{ lastListenAt: null, lastStudiedAt: null }]);
      });

      it('só sessão conta, e a escuta continua nula', async () => {
        const text = await save(me, draft());
        await sessionEnding(text.id, '2026-12-10T09:00:00.000Z');
        await sessionEnding(text.id, '2026-12-10T11:00:00.000Z');
        expect(await listTexts(getDb(), me)).toMatchObject([
          { lastListenAt: null, lastStudiedAt: '2026-12-10T11:00:00.000Z' },
        ]);
      });

      it('escuta mais recente que a sessão vale a escuta; sessão mais recente vale a sessão', async () => {
        const a = await save(me, draft({ title: 'A' }));
        const b = await save(me, draft({ title: 'B' }));
        await listenAt(a.id, '2026-12-12T10:00:00.000Z');
        await sessionEnding(a.id, '2026-12-11T10:00:00.000Z');
        await listenAt(b.id, '2026-12-11T10:00:00.000Z');
        await sessionEnding(b.id, '2026-12-12T10:00:00.000Z');
        const byTitle = Object.fromEntries((await listTexts(getDb(), me)).map((item) => [item.title, item]));
        expect(byTitle.A?.lastStudiedAt).toBe('2026-12-12T10:00:00.000Z');
        expect(byTitle.B?.lastStudiedAt).toBe('2026-12-12T10:00:00.000Z');
        expect(byTitle.B?.lastListenAt).toBe('2026-12-11T10:00:00.000Z');
      });

      it('sessão de outra conta apontando para o meu texto não entra', async () => {
        const text = await save(me, draft());
        await sessionEnding(text.id, '2026-12-10T09:00:00.000Z', other);
        expect(await listTexts(getDb(), me)).toMatchObject([{ lastStudiedAt: null }]);
      });
    });

    it('variante sem frases conta zero', async () => {
      await save(me, draft({ variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: [] }] }));
      expect((await listTexts(getDb(), me)).map((t) => t.sentenceCount)).toEqual([0]);
    });
  });
  describe('dados para a tela', () => {
    it('texto novo traz os idiomas padrão de Ajustes e as tags do usuário', async () => {
      expect(await readNewTextData(getDb(), me)).toEqual({
        language: 'en',
        translationLanguage: 'pt-BR',
        userTags: [],
        markOffsetMs: 150,
      });
      await getDb()
        .insert(userSettings)
        .values({ userId: me, defaultTextLanguage: 'fr', defaultTranslationLanguage: 'de' });
      await save(me, draft({ tags: ['b', 'a'] }));
      await save(other, draft({ tags: ['alheia'] }));
      expect(await readNewTextData(getDb(), me)).toEqual({
        language: 'fr',
        translationLanguage: 'de',
        userTags: ['a', 'b'],
        markOffsetMs: 150,
      });
    });

    it('a leitura para edição traz o texto e as tags usadas; inexistente, alheio e não-UUID dão não encontrado', async () => {
      const mine = await save(me, draft({ tags: ['x'] }));
      await save(me, draft({ tags: ['y'] }));
      expect(await readTextForEdit(getDb(), me, mine.id)).toEqual({
        status: 'found',
        text: mine,
        userTags: ['x', 'y'],
        markOffsetMs: 150,
      });
      await getDb().insert(userSettings).values({ userId: me, markOffsetMs: 275 });
      expect(await readTextForEdit(getDb(), me, mine.id)).toMatchObject({ markOffsetMs: 275 });
      expect(await readTextForEdit(getDb(), other, mine.id)).toEqual({ status: 'not-found' });
      expect(await readTextForEdit(getDb(), me, newId())).toEqual({ status: 'not-found' });
      expect(await readTextForEdit(getDb(), me, 'nao-e-uuid')).toEqual({ status: 'not-found' });
    });
  });
});
