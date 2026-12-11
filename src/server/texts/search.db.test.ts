import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { sentence, textTable, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { saveText, searchTexts } from './texts';
import { draft } from './texts.fixtures';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const one = (original: string) => [
  { original, endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
];

describe('busca de textos (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const find = (term: string, userId = me) => searchTexts(getDb(), userId, term);
  // Cria `count` textos "Texto n" para o número do texto de interesse existir.
  async function numbered(count: number) {
    const ids: string[] = [];
    for (let index = 1; index <= count; index++) {
      const input = draft({
        title: `Texto ${index}`,
        variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Sem nada.') }],
      });
      // biome-ignore lint/performance/noAwaitInLoops: o número do texto sai da ordem em que são gravados
      ids.push((await save(me, input)).id);
    }
    return ids;
  }

  describe('C-02: o que a busca acha', () => {
    it('acha por título, por frase do meio e pela segunda variante', async () => {
      const byTitle = await save(
        me,
        draft({
          title: 'The Lost Key',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Nada.') }],
        }),
      );
      const byMiddle = await save(
        me,
        draft({
          title: 'Outro',
          variants: [
            {
              label: '',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                {
                  original: 'First line.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                {
                  original: 'The rain in Spain stays mainly.',
                  endsParagraph: false,
                  translation: '',
                  note: '',
                  startMs: null,
                  endMs: null,
                },
                { original: 'Last line.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      );
      const bySecondVariant = await save(
        me,
        draft({
          title: 'Terceiro',
          variants: [
            { label: 'A', audioFileId: null, fullTranslation: '', sentences: one('Nada aqui.') },
            { label: 'B', audioFileId: null, fullTranslation: '', sentences: one('A unique platypus appears.') },
          ],
        }),
      );
      expect(await find('lost key')).toEqual([byTitle.id]);
      expect(await find('mainly')).toEqual([byMiddle.id]);
      expect(await find('platypus')).toEqual([bySecondVariant.id]);
      expect(await find('rain in spain stays')).toEqual([byMiddle.id]);
      expect(await find('inexistente')).toEqual([]);
    });

    it('ignora acento, maiúscula, apóstrofo curvo e espaço sobrando, dos dois lados', async () => {
      const text = await save(
        me,
        draft({
          title: 'Café da MANHÃ',
          variants: [
            { label: '', audioFileId: null, fullTranslation: '', sentences: one('It’s  a “quiet”   Évening.') },
          ],
        }),
      );
      expect((await find('cafe da manha')).sort()).toEqual([text.id]);
      expect(await find('CAFÉ')).toEqual([text.id]);
      expect(await find('  café   da   manhã  ')).toEqual([text.id]);
      expect(await find("it's a")).toEqual([text.id]);
      expect(await find('it’s a')).toEqual([text.id]);
      expect(await find('"quiet" evening')).toEqual([text.id]);
      expect(await find('é')).toEqual([text.id]);
    });

    it('espaço duplo gravado na frase é achado por termo com um espaço só', async () => {
      const text = await save(
        me,
        draft({
          title: 'X',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('um   dois') }],
        }),
      );
      expect(await find('um dois')).toEqual([text.id]);
    });

    it('termo vazio não acha nada', async () => {
      await save(me, draft());
      expect(await find('')).toEqual([]);
      expect(await find('   ')).toEqual([]);
      // Só marcas de acento soltas: o banco as tira e o padrão viraria "%%", que casa com tudo.
      expect(await find('\u0301')).toEqual([]);
      expect(await find(' \u0300\u0301 ')).toEqual([]);
    });

    it('"#012" e "#12" acham só o texto 12, não títulos com 12', async () => {
      const ids = await numbered(12);
      const decoy = await save(
        me,
        draft({
          title: 'Capítulo 12',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Nada.') }],
        }),
      );
      expect(await find('#12')).toEqual([ids[11]]);
      expect(await find('#012')).toEqual([ids[11]]);
      expect(await find('#12')).not.toContain(decoy.id);
    });

    it('"12" e "012" acham o texto 12 e também título e frase com o termo', async () => {
      const ids = await numbered(12);
      const inTitle = await save(
        me,
        draft({
          title: 'Capítulo 12',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Nada.') }],
        }),
      );
      const inSentence = await save(
        me,
        draft({
          title: 'Outro',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Eram 12 gatos.') }],
        }),
      );
      expect((await find('12')).sort()).toEqual([ids[11], inTitle.id, inSentence.id].sort());
      expect((await find('012')).sort()).toEqual([ids[11]].sort());
      expect(await find('#abc')).toEqual([]);
    });

    it('"#abc" é busca comum no texto', async () => {
      const text = await save(
        me,
        draft({
          title: 'Use #abc aqui',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('Nada.') }],
        }),
      );
      expect(await find('#abc')).toEqual([text.id]);
    });

    it('número maior que o inteiro do banco não dá erro nem acha texto', async () => {
      await numbered(2);
      expect(await find('#99999999999')).toEqual([]);
      expect(await find('99999999999')).toEqual([]);
      expect(await find('#2147483648')).toEqual([]);
    });

    it('"%", "_" e a barra invertida são texto comum', async () => {
      const percent = await save(
        me,
        draft({
          title: 'Desconto de 50% hoje',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('a') }],
        }),
      );
      const underscore = await save(
        me,
        draft({
          title: 'snake_case aqui',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('b') }],
        }),
      );
      const slash = await save(
        me,
        draft({
          title: 'Caminho a\\b',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('c') }],
        }),
      );
      await save(
        me,
        draft({
          title: 'Desconto de 505 hoje',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('d') }],
        }),
      );
      await save(
        me,
        draft({
          title: 'snakeXcase aqui',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('e') }],
        }),
      );
      await save(
        me,
        draft({
          title: 'Caminho aXb',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('f') }],
        }),
      );
      expect(await find('50%')).toEqual([percent.id]);
      expect(await find('%')).toEqual([percent.id]);
      expect(await find('_')).toEqual([underscore.id]);
      expect(await find('snake_case')).toEqual([underscore.id]);
      expect(await find('\\')).toEqual([slash.id]);
      expect(await find('a\\b')).toEqual([slash.id]);
    });

    it('termo com aspas simples não quebra a consulta', async () => {
      const text = await save(
        me,
        draft({
          title: "Rock 'n' roll",
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('x') }],
        }),
      );
      expect(await find("'n'")).toEqual([text.id]);
      expect(await find("'; drop table text; --")).toEqual([]);
    });
  });

  describe('C-03: arquivados, correção e usuários', () => {
    it('arquivado não aparece, nem por título, frase ou número', async () => {
      const text = await save(
        me,
        draft({
          title: 'Guardado',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('frase única') }],
        }),
      );
      expect(await find('guardado')).toEqual([text.id]);
      await getDb().update(textTable).set({ archivedAt: new Date() }).where(eq(textTable.id, text.id));
      expect(await find('guardado')).toEqual([]);
      expect(await find('frase unica')).toEqual([]);
      expect(await find('#1')).toEqual([]);
      expect(await find('1')).toEqual([]);
      await getDb().update(textTable).set({ archivedAt: null }).where(eq(textTable.id, text.id));
      expect(await find('guardado')).toEqual([text.id]);
    });

    it('frase corrigida é achada pelo texto novo e não pelo antigo', async () => {
      const text = await save(
        me,
        draft({
          title: 'T',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('The old sentence.') }],
        }),
      );
      expect(await find('old sentence')).toEqual([text.id]);
      const stored = text.variants[0]?.sentences[0];
      await save(me, {
        ...draft({ id: text.id, revision: text.revision, title: 'T' }),
        variants: [
          {
            id: text.variants[0]?.id,
            label: '',
            audioFileId: null,
            fullTranslation: '',
            sentences: [
              {
                id: stored?.id,
                original: 'A brand-new line.',
                endsParagraph: true,
                translation: '',
                note: '',
                startMs: null,
                endMs: null,
              },
            ],
          },
        ],
      });
      expect(await find('old sentence')).toEqual([]);
      expect(await find('brand-new')).toEqual([text.id]);
    });

    it('título corrigido é achado pelo novo e não pelo antigo', async () => {
      const text = await save(
        me,
        draft({
          title: 'Antigo',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('x') }],
        }),
      );
      await getDb().update(textTable).set({ title: 'Novíssimo' }).where(eq(textTable.id, text.id));
      expect(await find('antigo')).toEqual([]);
      expect(await find('novissimo')).toEqual([text.id]);
    });

    it('as colunas geradas acompanham o dado gravado direto', async () => {
      const text = await save(
        me,
        draft({ title: 'T', variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('abc') }] }),
      );
      await getDb().update(sentence).set({ original: 'Ação ÚNICA' });
      const rows = await getDb().execute<{ s: string }>(sql`select original_search as s from ${sentence}`);
      expect(rows.rows.map((row) => row.s)).toEqual(['acao unica']);
      expect(await find('acao unica')).toEqual([text.id]);
    });

    it('não acha texto de outro usuário', async () => {
      const mine = await save(
        me,
        draft({
          title: 'Segredo meu',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('palavra rara') }],
        }),
      );
      const theirs = await save(
        other,
        draft({
          title: 'Segredo deles',
          variants: [{ label: '', audioFileId: null, fullTranslation: '', sentences: one('palavra rara') }],
        }),
      );
      expect(await find('segredo')).toEqual([mine.id]);
      expect(await find('palavra rara')).toEqual([mine.id]);
      expect(await find('segredo', other)).toEqual([theirs.id]);
      expect(await find('#1', other)).toEqual([theirs.id]);
    });

    it('texto com várias frases iguais aparece uma vez só', async () => {
      const text = await save(
        me,
        draft({
          title: 'repete',
          variants: [
            {
              label: 'A',
              audioFileId: null,
              fullTranslation: '',
              sentences: [
                { original: 'repete', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
                { original: 'repete', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
            { label: 'B', audioFileId: null, fullTranslation: '', sentences: one('repete') },
          ],
        }),
      );
      expect(await find('repete')).toEqual([text.id]);
    });
  });

  describe('C-04: índices', () => {
    it('os dois índices de trigramas existem', async () => {
      const rows = await getDb().execute<{ indexname: string; indexdef: string }>(
        sql`select indexname, indexdef from pg_indexes where indexname in ('text_title_search_trgm_idx', 'sentence_original_search_trgm_idx')`,
      );
      const defs = Object.fromEntries(rows.rows.map((row) => [row.indexname, row.indexdef]));
      expect(defs.text_title_search_trgm_idx).toContain('USING gin (title_search gin_trgm_ops)');
      expect(defs.sentence_original_search_trgm_idx).toContain('USING gin (original_search gin_trgm_ops)');
    });
  });
});
