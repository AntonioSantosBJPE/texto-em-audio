import { notFound, redirect } from '@tanstack/react-router';
import { execValidator } from '@tanstack/react-start';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { toClientError } from './client-error';

const databaseError = () =>
  new DrizzleQueryError(
    'insert into "text" ("title", "notes") values ($1, $2)',
    ['titulo-secreto', 'nota-secreta'],
    Object.assign(new Error('invalid input syntax for type uuid: "valor "secreto""'), {
      code: '22P02',
      table: 'text',
      constraint: 'text_pkey',
      column: 'id',
    }),
  );

describe('C-05: o que o navegador pode ver de um erro', () => {
  it('erro de banco não passa, e o log leva o SQL e o código sem os valores', () => {
    const result = toClientError(databaseError());
    expect(result.pass).toBe(false);
    if (result.pass) return;
    expect(result.log).toMatchObject({
      name: 'Error',
      query: 'insert into "text" ("title", "notes") values ($1, $2)',
      code: '22P02',
      table: 'text',
      constraint: 'text_pkey',
      column: 'id',
      message: 'invalid input syntax for type uuid: "?"',
    });
    const logged = JSON.stringify(result.log);
    expect(logged).not.toMatch(/secret/);
    expect(result.log.stack).not.toHaveLength(0);
  });

  it('erro comum leva ao log a mensagem sem os trechos entre aspas nem endereços', () => {
    const result = toClientError(new Error("falha em 'segredo' http://storage/b/k?X-Amz-Signature=abc"));
    expect(result).toMatchObject({ pass: false, log: { message: "falha em '?' ?" } });
  });

  it.each([
    ['401 do authed', new Response('Não autenticado', { status: 401 })],
    ['redirecionamento', redirect({ to: '/login' })],
    ['não encontrado', notFound()],
  ])('%s passa', (_name, thrown) => {
    expect(toClientError(thrown).pass).toBe(true);
  });

  // O erro de validação de verdade: se o Start mudar o formato, este cai.
  it('erro de validação do Start passa', async () => {
    const error = await execValidator(z.object({ id: z.uuid() }), { id: 'x' }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(toClientError(error).pass).toBe(true);
  });

  it.each(['[]', '[1]', '{"code":"a","message":"b"}', '[{"message":"sem código"}]'])(
    'mensagem %s não é erro de validação',
    (message) => {
      expect(toClientError(new Error(message)).pass).toBe(false);
    },
  );
});
