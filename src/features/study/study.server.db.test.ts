import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listen, textTable, user } from '@/server/db/schema';
import { useTestDb } from '@/server/db/test-db';
import { saveText } from '@/server/texts/texts';
import { draft } from '@/server/texts/texts.fixtures';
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

const { recordStudyListen } = await import('./study.server');

// `__executeServer` é a entrada que o Start usa no servidor: roda `authed`, valida a entrada e só então o handler.
// Sem o compilador do Start o handler em si não é ligado aqui (a lógica dele é testada em server/settings).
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

describe('server function de gravar escuta', () => {
  const getDb = useTestDb();
  let textId: string;
  let variantId: string;
  beforeEach(async () => {
    current.db = getDb();
    current.userId = newId();
    await getDb()
      .insert(user)
      .values({ id: current.userId, name: 'eu', email: `eu-${current.userId}@exemplo.com` });
    const saved = await saveText(getDb(), current.userId, draft());
    if (saved.status !== 'saved') throw new Error('esperava salvo');
    textId = saved.text.id;
    variantId = saved.text.variants[0]?.id ?? '';
  });
  const valid = () => ({
    id: newId(),
    userId: current.userId,
    textId,
    variantId,
    listenedAt: new Date().toISOString(),
  });
  const count = async () => (await getDb().select().from(listen)).length;

  it('C-02: sem sessão responde 401 e não grava', async () => {
    current.userId = undefined;
    expect(status(await execute(recordStudyListen, valid()))).toBe(401);
    expect(await count()).toBe(0);
  });

  it('C-02: entrada válida passa pelo middleware e pela validação', async () => {
    expect((await execute(recordStudyListen, valid())).error).toBeUndefined();
  });

  it('a origem study e a playlist passam, e a ausência vale study', async () => {
    expect((await execute(recordStudyListen, { ...valid(), source: 'playlist' })).error).toBeUndefined();
    expect((await execute(recordStudyListen, { ...valid(), source: 'study' })).error).toBeUndefined();
    expect((await execute(recordStudyListen, valid())).error).toBeUndefined();
  });

  it('C-02: o horário com deslocamento também vale', async () => {
    const data = { ...valid(), listenedAt: '2026-01-01T10:00:00-03:00' };
    expect((await execute(recordStudyListen, data)).error).toBeUndefined();
  });

  describe('C-02: entrada inválida é recusada antes de gravar', () => {
    const invalid: [string, () => unknown][] = [
      ['ID que não é v7', () => ({ ...valid(), id: randomUUID() })],
      ['ID que não é UUID', () => ({ ...valid(), id: 'abc' })],
      ['texto que não é UUID', () => ({ ...valid(), textId: 'abc' })],
      ['variante que não é UUID', () => ({ ...valid(), variantId: '' })],
      ['horário que não é data', () => ({ ...valid(), listenedAt: 'ontem' })],
      ['horário só com a data', () => ({ ...valid(), listenedAt: '2026-01-01' })],
      ['fase vinda do cliente', () => ({ ...valid(), phase: 'done' })],
      ['origem fora do enum', () => ({ ...valid(), source: 'importada' })],
      ['origem que não é texto', () => ({ ...valid(), source: 1 })],
      ['userId que não é UUID', () => ({ ...valid(), userId: 'outro' })],
      ['sem corpo', () => undefined],
    ];
    it.each(invalid)('%s', async (_name, make) => {
      const outcome = await execute(recordStudyListen, make());
      expect(outcome.error).toBeInstanceOf(Error);
      expect(status(outcome)).toBeUndefined();
      expect(await count()).toBe(0);
    });
  });

  it('C-03: userId de outra conta no input passa na validação do schema', async () => {
    const data = { ...valid(), userId: newId() };
    expect((await execute(recordStudyListen, data)).error).toBeUndefined();
  });

  it('o texto de outra conta passa na validação e não grava', async () => {
    const otherId = newId();
    await getDb()
      .insert(user)
      .values({ id: otherId, name: 'outro', email: `o-${otherId}@exemplo.com` });
    await getDb().update(textTable).set({ userId: otherId }).where(eq(textTable.id, textId));
    expect((await execute(recordStudyListen, valid())).error).toBeUndefined();
    expect(await count()).toBe(0);
  });
});
