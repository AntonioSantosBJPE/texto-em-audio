import { notFound, redirect } from '@tanstack/react-router';
import { execValidator } from '@tanstack/react-start';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { registerSessionCheck } from '@/shared/lib/session-check-request';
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

type Client = (options: { next: () => Promise<unknown>; method: 'GET' | 'POST' }) => Promise<unknown>;
const client = serverFnGuard.options.client as unknown as Client;

describe('C-14: leitura recusada no navegador', () => {
  const failing = (method: 'GET' | 'POST', thrown: unknown) =>
    client({
      method,
      next: async () => {
        throw thrown;
      },
    });

  it('o 401 de uma leitura só falha depois da conferência da sessão', async () => {
    let release = () => {};
    registerSessionCheck(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const refused = new Response('', { status: 401 });
    let settled: unknown;
    const call = failing('GET', refused).catch((error: unknown) => {
      settled = error;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBeUndefined();
    release();
    await call;
    expect(settled).toBe(refused);
  });

  it('escrita recusada e outras falhas de leitura não conferem', async () => {
    const check = vi.fn(async () => {});
    registerSessionCheck(check);
    await expect(failing('POST', new Response('', { status: 401 }))).rejects.toBeInstanceOf(Response);
    await expect(failing('GET', new Response('', { status: 500 }))).rejects.toBeInstanceOf(Response);
    await expect(failing('GET', new Error('sem rede'))).rejects.toThrow('sem rede');
    expect(check).not.toHaveBeenCalled();
  });
});
