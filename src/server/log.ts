import { DrizzleQueryError } from 'drizzle-orm/errors';

export function logEvent(level: 'warn' | 'error', event: string, fields: Record<string, unknown> = {}): void {
  process.stderr.write(`${JSON.stringify({ level, event, ...fields })}\n`);
}

// Mensagens do banco repetem valores entre aspas e as do storage podem levar o endereço: os dois saem. A busca vai da
// primeira à última aspa, para um valor com aspas dentro não sobrar pela metade.
const mask = (message: string) => message.replace(/https?:\/\/\S+/g, '?').replace(/(["']).*\1/gs, '$1?$1');

// O que do erro pode ir ao log. Nunca o objeto inteiro nem a mensagem crua: levam parâmetros do SQL, e o erro do pool
// leva a conexão, com a senha do banco.
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { name: typeof error };
  const query = error instanceof DrizzleQueryError ? error.query : undefined;
  const source: unknown = error instanceof DrizzleQueryError ? error.cause : error;
  const { code, constraint, table, column, message } = (source ?? {}) as Record<string, unknown>;
  return {
    name: error.name,
    query,
    code,
    constraint,
    table,
    column,
    message: typeof message === 'string' ? mask(message) : undefined,
    // A primeira linha da pilha repete a mensagem, com os parâmetros.
    stack: error.stack?.split('\n').filter((line) => /^\s+at /.test(line)),
  };
}
