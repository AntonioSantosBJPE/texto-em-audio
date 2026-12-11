import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { userSettings } from '@/server/db/schema';
import { useTestDb } from '@/server/db/test-db';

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

const { getSettings, updateSettings } = await import('./settings.server');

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

describe('server functions de ajustes', () => {
  const getDb = useTestDb();
  beforeEach(() => {
    current.db = getDb();
    current.userId = '019f0000-0000-7000-8000-000000000001';
  });

  it('C-04: sem sessão, ler e salvar respondem 401', async () => {
    current.userId = undefined;
    expect(status(await execute(getSettings))).toBe(401);
    expect(status(await execute(updateSettings, { dailyGoalMinutes: 30 }))).toBe(401);
  });

  it('com sessão e entrada válida, passam pelo middleware e pela validação', async () => {
    expect((await execute(getSettings)).error).toBeUndefined();
    expect((await execute(updateSettings, { defaultTextLanguage: 'es' })).error).toBeUndefined();
    expect((await execute(updateSettings, { markOffsetMs: 0 })).error).toBeUndefined();
    expect((await execute(updateSettings, { markOffsetMs: 500 })).error).toBeUndefined();
  });

  describe('C-02: entrada inválida é recusada antes de gravar', () => {
    const invalid: [string, unknown][] = [
      ['idioma fora da lista', { defaultTextLanguage: 'ja' }],
      ['meta 0', { dailyGoalMinutes: 0 }],
      ['meta 7', { dailyGoalMinutes: 7 }],
      ['meta 185', { dailyGoalMinutes: 185 }],
      ['meta fracionária', { dailyGoalMinutes: 32.5 }],
      ['desconto negativo', { markOffsetMs: -25 }],
      ['desconto 525', { markOffsetMs: 525 }],
      ['desconto fora do passo de 25', { markOffsetMs: 110 }],
      ['desconto fracionário', { markOffsetMs: 150.5 }],
      ['patch vazio', {}],
      ['campo desconhecido (userId do cliente)', { dailyGoalMinutes: 30, userId: 'outro' }],
      ['sem corpo', undefined],
    ];
    it.each(invalid)('%s', async (_name, data) => {
      const outcome = await execute(updateSettings, data);
      expect(outcome.error).toBeInstanceOf(Error);
      expect(status(outcome)).toBeUndefined();
      expect(
        await getDb()
          .select()
          .from(userSettings)
          .where(eq(userSettings.userId, current.userId ?? '')),
      ).toEqual([]);
    });
  });
});
