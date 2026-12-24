import { and, asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextDocument, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { type ApplyWordOpInput, receivedWordOp } from '@/shared/words/schemas';
import { user, userSettings, word, wordStatusChange } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { receiveWordOp, recordWordOp } from './apply';
import { readDictionary, readTextWords } from './read';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const textOf = (originals: string[], overrides: Partial<TextInput> = {}) =>
  draft({
    language: 'en',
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
    ...overrides,
  });

type Body = ApplyWordOpInput extends infer Input
  ? Input extends ApplyWordOpInput
    ? Omit<Input, 'id' | 'at' | 'source' | 'language' | 'userId'>
    : never
  : never;

describe('escolhas de palavra (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'me');
  });

  async function save(input: TextInput, userId = me): Promise<TextDocument> {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(result.status);
    return result.text;
  }

  const opOf = (body: Body, extra: Partial<ApplyWordOpInput> = {}) =>
    ({
      ...body,
      id: newId(),
      at: new Date().toISOString(),
      source: 'words',
      language: 'en',
      userId: me,
      ...extra,
    }) as ApplyWordOpInput;

  const run = async (op: ApplyWordOpInput, userId = me) => (await recordWordOp(getDb(), userId, op)).status;
  const status = (terms: string[], value: 'new' | 'learning' | 'known' | 'ignored') =>
    run(opOf({ kind: 'status', terms, status: value }));
  const group = (term: string, baseTerm: string) => run(opOf({ kind: 'group', term, baseTerm }));
  const ungroup = (term: string) => run(opOf({ kind: 'ungroup', term }));

  // Termo -> "status<base".
  async function state(userId = me) {
    const rows = await getDb().select().from(word).where(eq(word.userId, userId)).orderBy(asc(word.term));
    const terms = new Map(rows.map((row) => [row.id, row.term]));
    return Object.fromEntries(
      rows.map((row) => [row.term, row.baseWordId ? `${row.status}<${terms.get(row.baseWordId)}` : row.status]),
    );
  }

  async function history(userId = me) {
    const rows = await getDb()
      .select({ change: wordStatusChange, term: word.term })
      .from(wordStatusChange)
      .innerJoin(word, eq(word.id, wordStatusChange.wordId))
      .where(eq(wordStatusChange.userId, userId))
      .orderBy(asc(wordStatusChange.receivedAt), asc(word.term), asc(wordStatusChange.kind));
    const all = await getDb().select().from(word).where(eq(word.userId, userId));
    const terms = new Map(all.map((row) => [row.id, row.term]));
    return rows
      .map(({ change, term }) =>
        change.baseWordId
          ? `${term} ${change.kind} ${change.fromStatus}>${change.toStatus} ${terms.get(change.baseWordId)}`
          : `${term} ${change.kind} ${change.fromStatus}>${change.toStatus}`,
      )
      .sort();
  }

  it('status: registra a troca, não a repetição, e o reenvio não duplica nem desfaz', async () => {
    await save(textOf(['Dog cat.']));
    const first = opOf({ kind: 'status', terms: ['dog', 'cat'], status: 'known' });

    expect(await run(first)).toBe('applied');
    expect(await status(['dog'], 'known')).toBe('applied');
    expect(await status(['dog'], 'learning')).toBe('applied');
    // Reenvio da primeira, depois de outra escolha: não volta a valer.
    expect(await run(first)).toBe('applied');

    expect(await state()).toEqual({ cat: 'known', dog: 'learning' });
    expect(await history()).toEqual(['cat status new>known', 'dog status known>learning', 'dog status new>known']);
    const [stored] = await getDb().select().from(wordStatusChange).where(eq(wordStatusChange.id, first.id));
    expect(stored?.source).toBe('words');
  });

  it('escolhas com o mesmo horário ficam na ordem em que foram gravadas, mesmo na mesma transação', async () => {
    await save(textOf(['Dog.']));
    const at = new Date().toISOString();
    await run(opOf({ kind: 'status', terms: ['dog'], status: 'known' }, { at }));
    // Relógio atrasado: o horário é segurado no da escolha anterior.
    const late = new Date(Date.parse(at) - 60_000).toISOString();
    await run(opOf({ kind: 'status', terms: ['dog'], status: 'learning' }, { at: late }));

    const rows = await getDb()
      .select()
      .from(wordStatusChange)
      .where(eq(wordStatusChange.userId, me))
      .orderBy(asc(wordStatusChange.changedAt), asc(wordStatusChange.receivedAt));
    expect(rows.map((row) => row.toStatus)).toEqual(['known', 'learning']);
    expect(rows[1]?.changedAt).toEqual(rows[0]?.changedAt);
    expect(rows[1]?.receivedAt.getTime()).toBeGreaterThan(rows[0]?.receivedAt.getTime() ?? Infinity);
  });

  it('agrupar leva a forma ao status da base; o status de uma vale para o grupo; separar mantém o espelhado', async () => {
    await save(textOf(['Go went gone.']));
    await status(['go'], 'known');
    await status(['went'], 'learning');

    expect(await group('went', 'go')).toBe('applied');
    expect(await state()).toEqual({ go: 'known', gone: 'new', went: 'known<go' });
    // Trocar pelo termo da forma muda a base e o grupo, com um registro só.
    expect(await status(['went'], 'ignored')).toBe('applied');
    expect(await state()).toEqual({ go: 'ignored', gone: 'new', went: 'ignored<go' });
    // Um nível só: escolher a forma leva à base dela.
    expect(await group('gone', 'went')).toBe('applied');
    expect(await state()).toEqual({ go: 'ignored', gone: 'ignored<go', went: 'ignored<go' });
    expect(await ungroup('went')).toBe('applied');
    expect(await ungroup('went')).toBe('applied');
    expect(await state()).toEqual({ go: 'ignored', gone: 'ignored<go', went: 'ignored' });

    expect(await history()).toEqual([
      'go status known>ignored',
      'go status new>known',
      'gone group new>ignored go',
      'went group learning>known go',
      'went status new>learning',
      'went ungroup ignored>ignored go',
    ]);
  });

  it('agrupar quem tem formas leva todas; o reenvio não duplica', async () => {
    await save(textOf(['Run runs running ran.']));
    await group('runs', 'run');
    await group('running', 'run');
    await status(['ran'], 'learning');
    const op = opOf({ kind: 'group', term: 'run', baseTerm: 'ran' });

    expect(await run(op)).toBe('applied');
    expect(await run(op)).toBe('applied');
    // Já está lá: nada.
    expect(await group('run', 'ran')).toBe('applied');

    expect(await state()).toEqual({
      ran: 'learning',
      run: 'learning<ran',
      running: 'learning<ran',
      runs: 'learning<ran',
    });
    expect((await history()).filter((line) => line.includes('group new>learning ran'))).toEqual([
      'run group new>learning ran',
      'running group new>learning ran',
      'runs group new>learning ran',
    ]);
  });

  it('D10: a base que não existe nasce com o status da forma, e não precisa estar em texto', async () => {
    const doc = await save(textOf(['Was.']));
    await status(['was'], 'learning');

    expect(await group('was', 'be')).toBe('applied');

    expect(await state()).toEqual({ be: 'learning', was: 'learning<be' });
    expect(await history()).toEqual([
      'be status new>learning',
      'was group learning>learning be',
      'was status new>learning',
    ]);
    const found = await readTextWords(getDb(), me, doc.id);
    expect(found.status === 'found' && found.words).toEqual([
      { term: 'be', status: 'learning', baseTerm: null, meaning: '', inText: false, texts: 0 },
      { term: 'was', status: 'learning', baseTerm: 'be', meaning: '', inText: true, texts: 1 },
    ]);
  });

  it('significado e anotação são da base; a base sem significado herda o da forma, que guarda o seu', async () => {
    await save(textOf(['Cats cat mice mouse.']));
    await run(opOf({ kind: 'meaning', term: 'cats', value: 'gatos' }));
    await run(opOf({ kind: 'meaning', term: 'mouse', value: 'rato' }));
    await run(opOf({ kind: 'meaning', term: 'mice', value: 'ratos' }));

    await group('cats', 'cat');
    await group('mice', 'mouse');
    // `cat` não tinha significado e herdou o da forma; `mouse` tinha o seu.
    expect((await readDictionary(getDb(), me, 'en')).words.map((w) => [w.term, w.meaning])).toEqual([
      ['cat', 'gatos'],
      ['cats', 'gatos'],
      ['mice', 'ratos'],
      ['mouse', 'rato'],
    ]);
    await run(opOf({ kind: 'meaning', term: 'cats', value: 'gato' }));
    await run(opOf({ kind: 'note', term: 'cats', value: 'animal' }));

    const rows = await getDb().select().from(word).where(eq(word.userId, me)).orderBy(asc(word.term));
    expect(rows.map((row) => [row.term, row.meaning, row.note])).toEqual([
      ['cat', 'gato', 'animal'],
      ['cats', 'gatos', ''],
      ['mice', 'ratos', ''],
      ['mouse', 'rato', ''],
    ]);
    expect(await history()).toEqual(['cats group new>new cat', 'mice group new>new mouse']);
  });

  it('o horário do histórico não volta atrás e o futuro é recusado', async () => {
    await save(textOf(['Dog.']));
    const late = new Date(Date.now() - 60_000).toISOString();
    await status(['dog'], 'known');
    await run(opOf({ kind: 'status', terms: ['dog'], status: 'new' }, { at: late }));
    const rows = await getDb().select().from(wordStatusChange).where(eq(wordStatusChange.userId, me));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.changedAt).toEqual(rows[1]?.changedAt);

    const future = new Date(Date.now() + 6 * 60_000).toISOString();
    expect(await run(opOf({ kind: 'status', terms: ['dog'], status: 'ignored' }, { at: future }))).toBe('rejected');
    expect(await state()).toEqual({ dog: 'new' });
  });

  it('recusa sem gravar o que não existe e o que não é palavra', async () => {
    await save(textOf(['Dogs dog.']));
    await group('dogs', 'dog');

    expect(await status(['cow'], 'known')).toBe('not-found');
    expect(await run(opOf({ kind: 'meaning', term: 'cow', value: 'vaca' }))).toBe('not-found');
    expect(await group('cow', 'dog')).toBe('not-found');
    expect(await ungroup('cow')).toBe('not-found');
    expect(await group('dog', 'two words')).toBe('invalid');
    expect(await group('dog', 'Hound')).toBe('invalid');
    // A base escolhida é forma do próprio termo.
    expect(await group('dog', 'dogs')).toBe('invalid');
    expect(await group('dog', 'dog')).toBe('applied');
    // Lote com um termo que sumiu do dicionário: os outros valem.
    expect(await status(['cow', 'dog'], 'known')).toBe('applied');

    expect(await state()).toEqual({ dog: 'known', dogs: 'known<dog' });
  });

  it('C-09: uma conta não lê nem muda a palavra da outra', async () => {
    const doc = await save(textOf(['Dog went.']));
    const other = await createUser(getDb(), 'other');

    for (const body of [
      { kind: 'status', terms: ['dog'], status: 'known' },
      { kind: 'meaning', term: 'dog', value: 'x' },
      { kind: 'note', term: 'dog', value: 'x' },
      { kind: 'group', term: 'dog', baseTerm: 'went' },
      { kind: 'ungroup', term: 'dog' },
    ] as Body[]) {
      // Um de cada vez: a conexão do teste é uma só.
      // biome-ignore lint/performance/noAwaitInLoops: em série de propósito
      expect(await run(opOf(body, { userId: other }), other)).toBe('not-found');
      // A fila de uma conta com a sessão de outra.
      expect(await run(opOf(body), other)).toBe('wrong_account');
    }

    expect(await readTextWords(getDb(), other, doc.id)).toEqual({ status: 'not-found' });
    expect((await readDictionary(getDb(), other, 'en')).words).toEqual([]);
    expect(await state()).toEqual({ dog: 'new', went: 'new' });
    expect(await history()).toEqual([]);
    const rows = await getDb()
      .select()
      .from(word)
      .where(and(eq(word.userId, me), eq(word.meaning, 'x')));
    expect(rows).toEqual([]);

    // A mesma palavra, da outra conta: cada uma com o seu status.
    await save(textOf(['Dog.']), other);
    await run(opOf({ kind: 'status', terms: ['dog'], status: 'ignored' }, { userId: other }), other);
    expect((await state()).dog).toBe('new');
    expect((await state(other)).dog).toBe('ignored');
  });

  it('texto que não existe ou ID que não é UUID: não encontrado', async () => {
    expect(await readTextWords(getDb(), me, newId())).toEqual({ status: 'not-found' });
    expect(await readTextWords(getDb(), me, 'x')).toEqual({ status: 'not-found' });
  });

  it('sem idioma pedido, o padrão vazio dá lugar ao idioma com mais palavras', async () => {
    await getDb().insert(userSettings).values({ userId: me, defaultTextLanguage: 'en' });
    expect(await readDictionary(getDb(), me)).toMatchObject({ language: 'en', languages: [], words: [] });
    await save(textOf(['Gato negro grande.'], { language: 'es' }));
    expect((await readDictionary(getDb(), me)).language).toBe('es');
    // Pedido sem palavras continua o pedido.
    expect(await readDictionary(getDb(), me, 'en')).toMatchObject({ language: 'en', languages: ['es'], words: [] });
    // Com uma palavra no padrão, ele vale mesmo tendo menos.
    await save(textOf(['Cat.']));
    expect((await readDictionary(getDb(), me)).language).toBe('en');
  });

  it('o dicionário soma o grupo sem repetir, com as tags dos textos, no idioma padrão', async () => {
    await save(textOf(['Cat cats.', 'Cats again.'], { tags: ['zoo'] }));
    await save(textOf(['Cats.'], { tags: ['bar', 'zoo'] }));
    await save(textOf(['Gato.'], { language: 'es', tags: [] }));
    await group('cats', 'cat');
    await getDb().insert(userSettings).values({ userId: me, defaultTextLanguage: 'en' });

    const dictionary = await readDictionary(getDb(), me);

    expect(dictionary.language).toBe('en');
    expect(dictionary.languages.toSorted()).toEqual(['en', 'es']);
    expect(dictionary.tags).toEqual(['bar', 'zoo']);
    expect(dictionary.words.map((w) => [w.term, w.baseTerm, w.texts, w.sentences, w.tags])).toEqual([
      ['again', null, 1, 1, [1]],
      ['cat', null, 2, 3, [0, 1]],
      ['cats', 'cat', 2, 3, [0, 1]],
    ]);
    expect((await readDictionary(getDb(), me, 'es')).words.map((w) => w.term)).toEqual(['gato']);
    // Nas palavras do texto, `texts` é do próprio termo.
    const doc = await save(textOf(['Cat.']));
    const found = await readTextWords(getDb(), me, doc.id);
    expect(found.status === 'found' && found.words.map((w) => [w.term, w.texts, w.inText])).toEqual([['cat', 2, true]]);
  });

  it('o que o esquema recusa é recusa definitiva, não erro, e não grava', async () => {
    await save(textOf(['Cats.']));
    const long = opOf({ kind: 'group', term: 'cats', baseTerm: 'a'.repeat(5000) });
    expect(await receiveWordOp(getDb(), me, receivedWordOp.parse(long))).toEqual({ status: 'invalid' });
    expect(await state()).toEqual({ cats: 'new' });
    const next = receivedWordOp.parse(opOf({ kind: 'status', terms: ['cats'], status: 'known' }));
    expect(await receiveWordOp(getDb(), me, next)).toEqual({ status: 'applied' });
  });

  it('um "termo" de 5.000 letras não impede salvar o texto nem vira palavra', async () => {
    const giant = Array.from({ length: 5000 }, (_, index) =>
      String.fromCharCode(97 + ((index * 7 + (index >> 4)) % 26)),
    );
    await save(textOf([`Dog ${giant.join('')} cat.`]));
    expect(Object.keys(await state())).toEqual(['cat', 'dog']);
  });
});
