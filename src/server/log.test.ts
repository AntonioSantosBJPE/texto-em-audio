import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describe, expect, it } from 'vitest';
import { describeError } from './log';

describe('B3: o que do erro vai ao log', () => {
  it('um parâmetro com linhas que parecem de pilha não entra na pilha', () => {
    const error = new DrizzleQueryError(
      'insert into "text" ("notes") values ($1)',
      ['primeira linha\n    at segredo-do-texto (nota:1:1)'],
      new Error('falhou'),
    );
    const logged = describeError(error);
    expect(JSON.stringify(logged)).not.toContain('segredo');
    expect(logged.stack).not.toHaveLength(0);
  });

  it('sem achar a mensagem na pilha, a pilha não vai ao log', () => {
    const error = new Error('falhou');
    error.stack = 'Error: outra coisa\n    at segredo (x:1:1)';
    expect(describeError(error).stack).toBeUndefined();
  });

  it.each(['postgres', 'postgresql', 'redis', 's3+https'])('endereço %s:// com senha é mascarado', (scheme) => {
    const logged = describeError(new Error(`sem conexão com ${scheme}://usuario:senha-secreta@banco:5432/app`));
    expect(logged.message).toBe('sem conexão com ?');
    expect(JSON.stringify(logged)).not.toContain('secreta');
  });

  it('uma mensagem que repete a do Drizzle perde os parâmetros', () => {
    const logged = describeError(new Error('Failed query: select $1\nparams: token-secreto'));
    expect(JSON.stringify(logged)).not.toContain('secreto');
  });
});
