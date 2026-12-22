import { DrizzleQueryError } from 'drizzle-orm/errors';

export function logEvent(level: 'warn' | 'error', event: string, fields: Record<string, unknown> = {}): void {
  process.stderr.write(`${JSON.stringify({ level, event, ...fields })}\n`);
}

// Mensagens do banco repetem valores entre aspas, as do storage e do driver podem levar o endereço (com senha) e a do
// Drizzle termina nos parâmetros: os três saem. A busca das aspas vai da primeira à última, para um valor com aspas dentro
// não sobrar pela metade.
export const maskText = (message: string) =>
  message
    .replace(/\bparams:.*$/s, 'params: ?')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '?')
    .replace(/(["']).*\1/gs, '$1?$1');

// A pilha começa pela mensagem, que leva os parâmetros e pode ter linhas iguais às da pilha: ela sai antes do filtro. Sem
// achar a mensagem não se sabe onde a pilha começa, e nada vai.
function stackFrames(error: Error): string[] | undefined {
  const { stack, message } = error;
  if (stack === undefined) return undefined;
  const at = stack.indexOf(message);
  if (at === -1) return undefined;
  return stack
    .slice(at + message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
}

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
    message: typeof message === 'string' ? maskText(message) : undefined,
    stack: stackFrames(error),
  };
}
