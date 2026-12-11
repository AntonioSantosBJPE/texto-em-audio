import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sentence, tag, textTable, textVariant } from '@/server/db/schema';
import { useTestDb } from '@/server/db/test-db';
import { newId } from '@/shared/lib/id';

// Bordas: a sessão (Better Auth), os cabeçalhos da requisição e o pool do app, que aqui é a transação do teste.
const current = vi.hoisted(() => ({ userId: undefined as string | undefined, db: undefined as unknown }));
vi.mock('@/server/auth/auth', () => ({
  auth: { api: { getSession: async () => (current.userId === undefined ? null : { user: { id: current.userId } }) } },
}));
vi.mock('@tanstack/react-start/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-start/server')>()),
  getRequestHeaders: () => new Headers(),
}));
vi.mock('@/server/db/client', () => ({
  db: new Proxy({}, { get: (_target, key) => Reflect.get(current.db as object, key) }),
}));

const { getNewTextData, getText, getTexts, saveText, searchTexts, archiveText, unarchiveText, deleteText } =
  await import('./texts.server');

// `__executeServer` é a entrada que o Start usa no servidor: roda `authed`, valida a entrada e só então o handler.
// Sem o compilador do Start o handler em si não é ligado aqui (a lógica dele é testada em server/texts).
type ServerEntry = { __executeServer: (options: { data?: unknown }) => Promise<{ error?: unknown }> };

function execute(fn: unknown, data?: unknown): Promise<{ error?: unknown }> {
  const storage = (globalThis as Record<symbol, { run: <R>(store: object, fn: () => R) => R } | undefined>)[
    Symbol.for('tanstack-start:start-storage-context')
  ];
  if (!storage) throw new Error('armazenamento de contexto do Start ausente');
  const store = {
    request: new Request('http://localhost/_serverFn/x'),
    startOptions: {},
    contextAfterGlobalMiddlewares: {},
    handlerType: 'serverFn',
    getRouter: () => undefined,
  };
  return storage.run(store, () => (fn as ServerEntry).__executeServer({ data }));
}

const status = (outcome: { error?: unknown }) => (outcome.error as Response | undefined)?.status;

type Json = Record<string, unknown>;
const valid = (): Json => ({
  id: newId(),
  revision: 0,
  title: 'Título',
  sourceUrl: '',
  language: 'en',
  translationLanguage: 'pt-BR',
  notes: '',
  tags: ['a'],
  variants: [
    {
      label: '',
      fullTranslation: '',
      audioFileId: null,
      sentences: [{ original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null }],
    },
  ],
});
const withChange = (change: Json): Json => ({ ...valid(), ...change });
const variants = (count: number): Json[] =>
  Array.from({ length: count }, (_, index) => ({
    audioFileId: null,
    label: `V${index}`,
    fullTranslation: '',
    sentences: [],
  }));
const oneSentence = (change: Json): Json => ({
  variants: [
    {
      label: '',
      fullTranslation: '',
      audioFileId: null,
      sentences: [
        { original: 'One.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null, ...change },
      ],
    },
  ],
});
const withFull = (fullTranslation: string): Json => ({
  variants: [{ audioFileId: null, label: '', fullTranslation, sentences: [] }],
});

describe('server functions de textos', () => {
  const getDb = useTestDb();
  beforeEach(() => {
    current.db = getDb();
    current.userId = '019f0000-0000-7000-8000-000000000001';
  });

  it('C-09: sem sessão, toda função responde 401', async () => {
    current.userId = undefined;
    expect(status(await execute(getTexts))).toBe(401);
    expect(status(await execute(getNewTextData))).toBe(401);
    expect(status(await execute(getText, { id: newId() }))).toBe(401);
    expect(status(await execute(saveText, valid()))).toBe(401);
    expect(status(await execute(searchTexts, { term: 'a' }))).toBe(401);
    expect(status(await execute(archiveText, { id: newId() }))).toBe(401);
    expect(status(await execute(unarchiveText, { id: newId() }))).toBe(401);
    expect(status(await execute(deleteText, { id: newId() }))).toBe(401);
  });

  it('com sessão e entrada válida, passam pelo middleware e pela validação', async () => {
    expect((await execute(getTexts)).error).toBeUndefined();
    expect((await execute(getNewTextData)).error).toBeUndefined();
    expect((await execute(getText, { id: newId() })).error).toBeUndefined();
    expect((await execute(saveText, valid())).error).toBeUndefined();
    expect((await execute(searchTexts, { term: 'a' })).error).toBeUndefined();
    expect((await execute(archiveText, { id: newId() })).error).toBeUndefined();
    expect((await execute(unarchiveText, { id: newId() })).error).toBeUndefined();
    expect((await execute(deleteText, { id: newId() })).error).toBeUndefined();
    expect((await execute(deleteText, { id: newId(), userId: 'outro' })).error).toBeInstanceOf(Error);
  });

  it('a busca recusa termo com mais de 100 caracteres e campo de usuário vindo do cliente', async () => {
    expect((await execute(searchTexts, { term: 'a'.repeat(101) })).error).toBeInstanceOf(Error);
    expect((await execute(searchTexts, { term: 'a', userId: 'outro' })).error).toBeInstanceOf(Error);
    expect((await execute(searchTexts, { term: 'a'.repeat(100) })).error).toBeUndefined();
  });

  it('a validação normaliza tags e fonte (o handler recebe o que o esquema devolve)', async () => {
    const { saveTextInput } = await import('./schemas');
    const parsed = saveTextInput.parse(
      withChange({ tags: ['#Vida Diária', 'ok'], sourceUrl: 'exemplo.com', title: '  Oi ' }),
    );
    expect(parsed).toMatchObject({ tags: ['vida-diária', 'ok'], sourceUrl: 'https://exemplo.com', title: 'Oi' });
  });

  describe('C-06: entrada inválida é recusada antes de gravar', () => {
    const invalid: [string, unknown][] = [
      ['título vazio', withChange({ title: '   ' })],
      ['título de 121 caracteres', withChange({ title: 'a'.repeat(121) })],
      ['notas de 20001 caracteres', withChange({ notes: 'a'.repeat(20_001) })],
      [
        'texto de 20001 caracteres numa variante',
        withChange({
          variants: [
            {
              label: '',
              fullTranslation: '',
              audioFileId: null,
              sentences: [
                {
                  original: 'a'.repeat(20_001),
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
      ],
      [
        '501 frases',
        withChange({
          variants: [
            {
              label: '',
              fullTranslation: '',
              audioFileId: null,
              sentences: Array.from({ length: 501 }, () => ({
                original: 'a.',
                endsParagraph: false,
                translation: '',
                note: '',
                startMs: null,
                endMs: null,
              })),
            },
          ],
        }),
      ],
      [
        'frase vazia',
        withChange({
          variants: [
            {
              label: '',
              fullTranslation: '',
              audioFileId: null,
              sentences: [
                { original: ' ', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
              ],
            },
          ],
        }),
      ],
      ['idioma fora da lista', withChange({ language: 'ja' })],
      ['idioma de tradução fora da lista', withChange({ translationLanguage: 'xx' })],
      ['idiomas iguais', withChange({ language: 'es', translationLanguage: 'es' })],
      ['fonte javascript:', withChange({ sourceUrl: 'javascript:alert(1)' })],
      ['fonte ftp', withChange({ sourceUrl: 'ftp://exemplo.com' })],
      ['zero variantes', withChange({ variants: [] })],
      ['cinco variantes', withChange({ variants: variants(5) })],
      [
        'nomes de variante repetidos',
        withChange({
          variants: [
            { audioFileId: null, label: 'A', fullTranslation: '', sentences: [] },
            { audioFileId: null, label: 'a', fullTranslation: '', sentences: [] },
          ],
        }),
      ],
      [
        'variante sem nome entre duas',
        withChange({
          variants: [
            { audioFileId: null, label: 'A', fullTranslation: '', sentences: [] },
            { audioFileId: null, label: ' ', fullTranslation: '', sentences: [] },
          ],
        }),
      ],
      [
        'nome de variante com 41 caracteres',
        withChange({ variants: [{ label: 'a'.repeat(41), fullTranslation: '', sentences: [] }] }),
      ],
      ['11 tags', withChange({ tags: Array.from({ length: 11 }, (_, index) => `t${index}`) })],
      ['tag vazia depois de normalizar', withChange({ tags: ['###'] })],
      ['tags repetidas', withChange({ tags: ['a', '#A'] })],
      ['revisão negativa', withChange({ revision: -1 })],
      ['revisão fracionária', withChange({ revision: 1.5 })],
      ['ID do texto que não é UUID', withChange({ id: 'abc' })],
      ['campo desconhecido (userId do cliente)', withChange({ userId: 'outro' })],
      ['tradução da frase de 2001 caracteres', withChange(oneSentence({ translation: 'a'.repeat(2001) }))],
      ['nota da frase de 2001 caracteres', withChange(oneSentence({ note: 'a'.repeat(2001) }))],
      ['tradução completa de 30001 caracteres', withChange(withFull('a'.repeat(30_001)))],
      [
        'frase sem os campos novos (app antigo)',
        withChange({
          variants: [
            {
              audioFileId: null,
              label: '',
              fullTranslation: '',
              sentences: [{ original: 'One.', endsParagraph: true }],
            },
          ],
        }),
      ],
      ['variante sem a tradução completa (app antigo)', withChange({ variants: [{ label: '', sentences: [] }] })],
      ['sem corpo', undefined],
    ];
    it.each(invalid)('%s', async (_name, data) => {
      const outcome = await execute(saveText, data);
      expect(outcome.error).toBeInstanceOf(Error);
      expect(status(outcome)).toBeUndefined();
      expect(await getDb().select().from(textTable)).toEqual([]);
      expect(await getDb().select().from(textVariant)).toEqual([]);
      expect(await getDb().select().from(sentence)).toEqual([]);
      expect(await getDb().select().from(tag)).toEqual([]);
    });

    it('nos limites exatos passa; a quebra na tradução da frase vira espaço e só espaços é vazio', async () => {
      const { saveTextInput } = await import('./schemas');
      const ok = (change: Json) => saveTextInput.parse(withChange(change)).variants[0]?.sentences[0];
      const limit = ok(oneSentence({ translation: 'a'.repeat(2000), note: 'b'.repeat(2000) }));
      expect([limit?.translation.length, limit?.note.length]).toEqual([2000, 2000]);
      expect(saveTextInput.parse(withChange(withFull('c'.repeat(30_000)))).variants[0]?.fullTranslation).toHaveLength(
        30_000,
      );
      expect(ok(oneSentence({ translation: 'Um\ndois', note: 'a\n\nb' }))).toMatchObject({
        translation: 'Um dois',
        note: 'a\n\nb',
      });
      expect(ok(oneSentence({ translation: ' \n ', note: '  ' }))).toMatchObject({ translation: '', note: '' });
    });

    it('as mensagens vêm em português', async () => {
      const { saveTextInput } = await import('./schemas');
      const messages = (input: Json) => saveTextInput.safeParse(input).error?.issues.map((issue) => issue.message);
      expect(messages(withChange({ title: '' }))).toEqual(['Dê um título ao texto.']);
      expect(messages(withChange({ language: 'es', translationLanguage: 'es' }))).toEqual([
        'A tradução precisa ser em outro idioma que o do texto.',
      ]);
      expect(messages(withChange({ sourceUrl: 'javascript:1' }))).toEqual([
        'Informe um endereço http ou https válido.',
      ]);
    });
  });
});
