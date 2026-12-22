import { once } from 'node:events';
import { type AddressInfo, createServer, type Socket } from 'node:net';
import { Client, type Pool, type PoolConfig } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool } from './pool';

const url = process.env.TEST_DATABASE_URL ?? '';
const pools: Pool[] = [];
const closers: (() => void)[] = [];

function open(target = url, overrides?: PoolConfig) {
  const pool = createPool(target, overrides);
  pools.push(pool);
  return pool;
}

async function terminate(pid: number) {
  const admin = new Client({ connectionString: url });
  await admin.connect();
  try {
    await admin.query('select pg_terminate_backend($1)', [pid]);
  } finally {
    await admin.end();
  }
}

const pidOf = async (runner: { query: Pool['query'] }) =>
  (await runner.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]?.pid ?? 0;

// Aceita a conexão e nunca responde.
async function muteServer() {
  const sockets: Socket[] = [];
  const server = createServer((socket) => {
    sockets.push(socket);
    socket.on('error', () => {});
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  closers.push(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of closers.splice(0)) close();
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
});

describe('C-03: conexão derrubada pelo Postgres', () => {
  it('ociosa no pool: registra, não derruba o processo, e a consulta seguinte funciona', async () => {
    const logged = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const pool = open();
    await terminate(await pidOf(pool));
    await vi.waitFor(() => expect(logged.mock.calls.join('')).toContain('"event":"db.idle_error"'));
    expect((await pool.query('select 1 as ok')).rows).toEqual([{ ok: 1 }]);
  });

  it('emprestada, entre duas consultas: a consulta nela falha e o pool segue', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const pool = open();
    const client = await pool.connect();
    const ended = new Promise((resolve) => client.once('end', resolve));
    await terminate(await pidOf(client));
    await ended;
    await expect(client.query('select 1')).rejects.toThrow();
    client.release(true);
    expect((await pool.query('select 1 as ok')).rows).toEqual([{ ok: 1 }]);
  });
});

describe('C-04: banco que não responde falha em tempo limitado', () => {
  it('os prazos do app estão no pool e valem no servidor', async () => {
    const pool = open();
    expect(pool.options).toMatchObject({ connectionTimeoutMillis: 5000, query_timeout: 20_000, keepAlive: true });
    expect((await pool.query('show statement_timeout')).rows).toEqual([{ statement_timeout: '15s' }]);
  });

  it('servidor que aceita e não responde: a conexão falha no prazo', async () => {
    const pool = open(`postgres://u:p@127.0.0.1:${await muteServer()}/db`, { connectionTimeoutMillis: 200 });
    await expect(pool.query('select 1')).rejects.toThrow(/timeout/i);
  });

  it('consulta presa é cancelada pelo servidor', async () => {
    const pool = open(url, { statement_timeout: 200 });
    await expect(pool.query('select pg_sleep(2)')).rejects.toThrow(/statement timeout/);
  });

  it('sem resposta do servidor, a consulta falha no prazo do cliente', async () => {
    const pool = open(url, { statement_timeout: 0, query_timeout: 200 });
    await expect(pool.query('select pg_sleep(1)')).rejects.toThrow(/Query read timeout/);
  });
});
