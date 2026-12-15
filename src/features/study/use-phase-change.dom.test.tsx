import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/shared/lib/test/deferred';

const server = vi.hoisted(() => ({ changeStudyPhase: vi.fn() }));
vi.mock('./study.server', () => server);
const { usePhaseChange } = await import('./use-phase-change');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';

function setup() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => usePhaseChange(TEXT_ID), { wrapper });
  return { ...view, invalidate };
}
const ids = () => server.changeStudyPhase.mock.calls.map((call) => call[0].data.id);

beforeEach(() => server.changeStudyPhase.mockReset());

describe('C-07: usePhaseChange', () => {
  it('reenviar o mesmo conteúdo depois de uma falha usa o mesmo ID; outro conteúdo, ID novo', async () => {
    // `mockRejectedValue` (persistente) faz o vitest acusar o erro como falha do teste; cada falha é uma resposta própria.
    for (let call = 0; call < 4; call++) server.changeStudyPhase.mockRejectedValueOnce(new Error('rede'));
    const { result } = setup();
    await act(() => result.current('practicing', 'mastering', 80));
    await act(() => result.current('practicing', 'mastering', 80));
    await act(() => result.current('practicing', 'mastering', 95));
    await act(() => result.current('practicing', 'done', 95));
    const [a, b, c, d] = ids();
    expect(b).toBe(a);
    expect(new Set([a, c, d]).size).toBe(3);
  });

  it('depois de gravar, o mesmo conteúdo é uma mudança nova (ID novo)', async () => {
    server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
    const { result } = setup();
    await act(() => result.current('practicing', 'mastering', 80));
    await act(() => result.current('practicing', 'mastering', 80));
    expect(ids()[1]).not.toBe(ids()[0]);
  });

  it('gravada, conflito e não encontrado invalidam a raiz do texto; falha e horário recusado, não', async () => {
    const { result, invalidate } = setup();
    const outcomes: string[] = [];
    for (const answer of [
      { status: 'recorded' },
      { status: 'conflict', currentPhase: 'done' },
      { status: 'not-found' },
      { status: 'rejected' },
    ]) {
      server.changeStudyPhase.mockResolvedValueOnce(answer);
      // biome-ignore lint/performance/noAwaitInLoops: uma resposta de cada vez
      const outcome = await act(() => result.current('practicing', 'mastering', 80));
      outcomes.push(outcome?.status ?? 'nulo');
    }
    server.changeStudyPhase.mockRejectedValueOnce(new Error('rede'));
    outcomes.push((await act(() => result.current('practicing', 'mastering', 80)))?.status ?? 'nulo');
    expect(outcomes).toEqual(['recorded', 'conflict', 'not-found', 'failed', 'failed']);
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['text', TEXT_ID] });
  });

  it('com a primeira chamada pendente, a segunda não envia nada', async () => {
    const first = deferred<{ status: 'recorded' }>();
    server.changeStudyPhase.mockImplementation(() => first.promise);
    const { result } = setup();
    let pending: ReturnType<typeof result.current> | undefined;
    act(() => {
      pending = result.current('practicing', 'mastering', 80);
    });
    const second = await act(() => result.current('practicing', 'mastering', 80));
    expect(second).toBeNull();
    expect(server.changeStudyPhase).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve({ status: 'recorded' });
      await pending;
    });
    expect((await pending)?.status).toBe('recorded');
  });

  it('resposta que chega depois de a tela sair é ignorada, mas a raiz do texto é invalidada', async () => {
    const first = deferred<{ status: 'recorded' }>();
    server.changeStudyPhase.mockImplementation(() => first.promise);
    const { result, unmount, invalidate } = setup();
    let pending: ReturnType<typeof result.current> | undefined;
    act(() => {
      pending = result.current('practicing', 'mastering', 80);
    });
    unmount();
    first.resolve({ status: 'recorded' });
    expect(await pending).toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
