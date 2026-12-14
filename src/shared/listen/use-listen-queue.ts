import { useRef, useSyncExternalStore } from 'react';
import { getListenQueue } from './listen';
import { EMPTY_LISTEN_QUEUE_STATE, type ListenQueueState } from './listen-queue';

const noopSubscribe = () => () => undefined;
const emptyState = () => EMPTY_LISTEN_QUEUE_STATE;

export function useListenQueueState(): ListenQueueState {
  const queue = getListenQueue();
  return useSyncExternalStore(queue?.subscribe ?? noopSubscribe, queue?.getSnapshot ?? emptyState, emptyState);
}

// O contador de escutas de um texto: o total do servidor mais o que ainda está na fila, e nunca desce (D6). Entre a
// fila soltar o item e a consulta do texto chegar com o total novo, a soma cairia um instante; o maior valor já mostrado
// segura esse intervalo.
export function useListenCount(textId: string, serverTotal: number): number {
  const { pendingByText } = useListenQueueState();
  const shown = useRef<{ textId: string; value: number }>({ textId, value: 0 });
  const current = serverTotal + (pendingByText[textId] ?? 0);
  if (shown.current.textId !== textId) shown.current = { textId, value: 0 };
  shown.current.value = Math.max(shown.current.value, current);
  return shown.current.value;
}
