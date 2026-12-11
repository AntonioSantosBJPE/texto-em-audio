import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYABLE_MAX_VARIANTS } from '@/domain/audio';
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

const { getPlayableAudios } = await import('./player.server');

// Mesma entrada que o Start usa no servidor (ver texts.server.db.test.ts): roda `authed`, valida e só então o handler.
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
const ids = (count: number) => Array.from({ length: count }, () => newId());

describe('C-03: server function dos áudios para tocar', () => {
  const getDb = useTestDb();
  beforeEach(() => {
    current.db = getDb();
    current.userId = '019f0000-0000-7000-8000-000000000001';
  });

  it('sem sessão, responde 401', async () => {
    current.userId = undefined;
    expect(status(await execute(getPlayableAudios, { variantIds: ids(1) }))).toBe(401);
  });

  it('com sessão passa, até 500 variantes', async () => {
    expect((await execute(getPlayableAudios, { variantIds: [] })).error).toBeUndefined();
    expect((await execute(getPlayableAudios, { variantIds: ids(PLAYABLE_MAX_VARIANTS) })).error).toBeUndefined();
  });

  it('recusa mais de 500, id que não é UUID e campo de usuário vindo do cliente', async () => {
    expect((await execute(getPlayableAudios, { variantIds: ids(PLAYABLE_MAX_VARIANTS + 1) })).error).toBeInstanceOf(
      Error,
    );
    expect((await execute(getPlayableAudios, { variantIds: ['x'] })).error).toBeInstanceOf(Error);
    expect((await execute(getPlayableAudios, { variantIds: [], userId: 'outro' })).error).toBeInstanceOf(Error);
    expect((await execute(getPlayableAudios, {})).error).toBeInstanceOf(Error);
  });
});
