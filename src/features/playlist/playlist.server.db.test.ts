import { beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '@/server/db/schema';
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

const { getPlayableTexts } = await import('./playlist.server');

// Mesma entrada que o Start usa no servidor (ver player.server.db.test.ts): roda `authed` e valida; o handler em si é coberto por `playable.db.test.ts`.
type ServerEntry = { __executeServer: (options: { data?: unknown }) => Promise<{ error?: unknown; result?: unknown }> };

function execute(fn: unknown, data?: unknown) {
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

describe('C-01: server function dos textos tocáveis', () => {
  const getDb = useTestDb();
  beforeEach(async () => {
    current.db = getDb();
    current.userId = newId();
    await getDb()
      .insert(user)
      .values({ id: current.userId, name: 'eu', email: `eu-${current.userId}@exemplo.com` });
  });

  it('sem sessão responde 401', async () => {
    current.userId = undefined;
    expect(status(await execute(getPlayableTexts, {}))).toBe(401);
  });

  it('entrada com campo extra é recusada antes de consultar', async () => {
    const outcome = await execute(getPlayableTexts, { userId: newId() });
    expect(outcome.error).toBeInstanceOf(Error);
    expect(status(outcome)).toBeUndefined();
  });

  it('com sessão e sem entrada, passa pelo middleware e pela validação', async () => {
    expect((await execute(getPlayableTexts, {})).error).toBeUndefined();
  });
});
