import { notFound, redirect } from '@tanstack/react-router';
import { execValidator } from '@tanstack/react-start';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { serverFnGuard } from './function-middleware.server';

type Server = (options: { next: () => Promise<unknown> }) => Promise<unknown>;
const server = serverFnGuard.options.server as unknown as Server;

const failWith = (thrown: unknown) =>
  server({
    next: async () => {
      throw thrown;
    },
  }).catch((error: unknown) => error);

const stderr = () => vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

afterEach(() => vi.restoreAllMocks());

describe('C-05: erro de server function', () => {
  it('o cliente recebe a mensagem genérica e o log do servidor o erro sem os valores', async () => {
    const written = stderr();
    const thrown = new DrizzleQueryError(
      'select * from "text" where "title" = $1',
      ['titulo-secreto'],
      Object.assign(new Error('value "titulo-secreto" is out of range'), { code: '22003' }),
    );
    const error = (await failWith(thrown)) as Error;
    expect(error.message).toBe('Falha no servidor');
    expect(error.cause).toBeUndefined();
    expect(Object.keys(error)).toEqual([]);
    const line = String(written.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ level: 'error', event: 'serverfn.failed', code: '22003' });
    expect(line).not.toContain('titulo-secreto');
  });

  it('redirecionamento, não encontrado, 401 e validação passam intactos e sem log', async () => {
    const written = stderr();
    const validation = await execValidator(z.object({ id: z.uuid() }), {}).catch((thrown: unknown) => thrown);
    const thrown = [redirect({ to: '/login' }), notFound(), new Response('', { status: 401 }), validation];
    const received = await Promise.all(thrown.map(failWith));
    received.forEach((error, index) => {
      expect(error).toBe(thrown[index]);
    });
    expect(written).not.toHaveBeenCalled();
  });

  it('sem erro, o resultado segue', async () => {
    const result = { result: 1 };
    expect(await server({ next: async () => result })).toBe(result);
  });
});
