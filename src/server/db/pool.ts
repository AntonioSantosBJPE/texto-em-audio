import { Pool, type PoolConfig } from 'pg';
import { describeError, logEvent } from '../log';

// O servidor cancela a consulta presa (ou a espera de trava) antes de o cliente desistir, e a conexão segue boa; o
// prazo do cliente, maior, é para o banco que não responde.
const TIMEOUTS = {
  connectionTimeoutMillis: 5_000,
  statement_timeout: 15_000,
  query_timeout: 20_000,
  keepAlive: true,
} satisfies PoolConfig;

export function createPool(url: string, overrides: PoolConfig = {}): Pool {
  const pool = new Pool({ connectionString: url, ...TIMEOUTS, ...overrides });
  // Sem ouvinte, a conexão ociosa que o Postgres derruba encerra o processo.
  pool.on('error', (error) => logEvent('warn', 'db.idle_error', describeError(error)));
  // O pool tira o próprio ouvinte da conexão emprestada: uma queda entre duas consultas de uma transação também
  // encerraria o processo. A consulta seguinte falha e quem a fez registra.
  pool.on('connect', (client) => client.on('error', () => {}));
  return pool;
}
