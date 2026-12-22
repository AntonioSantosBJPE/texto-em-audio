import { isNotFound, isRedirect } from '@tanstack/react-router';
import { describeError } from '../log';

export type ClientError = { pass: true } | { pass: false; log: Record<string, unknown> };

// O Start lança a falha do `validator` como `Error` comum com a lista de issues em JSON na mensagem.
function isValidationError(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== 'Error') return false;
  try {
    const issues: unknown = JSON.parse(error.message);
    return (
      Array.isArray(issues) &&
      issues.length > 0 &&
      issues.every((issue) => typeof issue?.message === 'string' && typeof issue?.code === 'string')
    );
  } catch {
    return false;
  }
}

// O que chega ao navegador como veio e o que vira mensagem genérica, com o que registrar no servidor.
export function toClientError(error: unknown): ClientError {
  // `Response`: o 401 do `authed` e o redirecionamento.
  if (error instanceof Response || isRedirect(error) || isNotFound(error) || isValidationError(error)) {
    return { pass: true };
  }
  return { pass: false, log: describeError(error) };
}
