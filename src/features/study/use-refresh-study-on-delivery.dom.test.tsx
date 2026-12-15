import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { textEntityKeys } from '@/shared/lib/text-keys';
import type { QueuedListen } from '@/shared/listen/listen-queue';

let deliver: (item: QueuedListen) => void = () => {};
vi.mock('@/shared/listen/use-listen-queue', () => ({
  useOnListenDelivered: (onDelivered: (item: QueuedListen) => void) => {
    deliver = onDelivered;
  },
}));
const { useRefreshStudyOnDelivery } = await import('./use-refresh-study-on-delivery');

afterEach(cleanup);

function setup(textId: string, others: string[] = []) {
  const queryClient = new QueryClient();
  for (const id of [textId, ...others]) queryClient.setQueryData(textEntityKeys.study(id), { status: 'found' });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  renderHook(() => useRefreshStudyOnDelivery(textId), { wrapper });
  return queryClient;
}

const listen = (textId: string) => ({ textId }) as QueuedListen;
const invalidated = (queryClient: QueryClient, id: string) =>
  queryClient.getQueryState(textEntityKeys.study(id))?.isInvalidated;

it('C-05: a entrega de uma escuta do texto invalida a visão de estudo dele', () => {
  const queryClient = setup('a', ['b']);
  expect(invalidated(queryClient, 'a')).toBe(false);
  deliver(listen('a'));
  expect(invalidated(queryClient, 'a')).toBe(true);
  expect(invalidated(queryClient, 'b')).toBe(false);
});

it('a escuta de outro texto não invalida a visão deste', () => {
  const queryClient = setup('a');
  deliver(listen('b'));
  expect(invalidated(queryClient, 'a')).toBe(false);
});
