import { beforeEach, expect, it, vi } from 'vitest';

// Borda: o contexto da requisição só existe dentro do servidor do Start.
const request = vi.hoisted(() => ({ context: undefined as { nonce?: string } | undefined }));
vi.mock('@tanstack/react-start', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-start')>()),
  getGlobalStartContext: () => request.context,
}));

const { getRouter } = await import('@/router');

beforeEach(() => {
  request.context = undefined;
});

it('cada chamada de getRouter cria um QueryClient próprio, com cache separado', () => {
  const first = getRouter().options.context.queryClient;
  const second = getRouter().options.context.queryClient;
  expect(first).not.toBe(second);
  first.setQueryData(['segredo'], 'do usuário A');
  expect(second.getQueryData(['segredo'])).toBeUndefined();
});

it('o nonce do CSP da requisição vai para o SSR do roteador', () => {
  request.context = { nonce: 'nonce-da-requisicao' };
  expect(getRouter().options.ssr).toEqual({ nonce: 'nonce-da-requisicao' });
});

it('sem nonce (dev e cliente), o roteador não marca scripts', () => {
  expect(getRouter().options.ssr).toBeUndefined();
});
