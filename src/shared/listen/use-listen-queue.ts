import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getListenQueue } from './listen';
import { EMPTY_LISTEN_QUEUE_STATE, type ListenQueueState, type QueuedListen } from './listen-queue';
import { getStudyQueue } from './study-queue';
import type { QueuedStudySession } from './study-session-queue';

const noopSubscribe = () => () => undefined;
const emptyState = () => EMPTY_LISTEN_QUEUE_STATE;

export function useListenQueueState(): ListenQueueState {
  const queue = getListenQueue();
  return useSyncExternalStore(queue?.subscribe ?? noopSubscribe, queue?.getSnapshot ?? emptyState, emptyState);
}

// A fila de sessões de estudo: o menu "Apagar" (sessão a caminho trava o apagar) e o aviso de armazenamento cheio.
export function useStudyQueueState(): ListenQueueState {
  const queue = getStudyQueue();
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

// O servidor confirmou uma escuta (a fila a soltou): a tela invalida a consulta que mostra o total, com a chave dela. O
// total do servidor só muda depois disso; sem este aviso, a tela aberta ficaria com o número velho até recarregar.
export function useOnListenDelivered(onDelivered: (item: QueuedListen) => void): void {
  const latest = useRef(onDelivered);
  useEffect(() => {
    latest.current = onDelivered;
  });
  useEffect(() => getListenQueue()?.onDelivered((item) => latest.current(item)), []);
}

// Par do anterior para as sessões de estudo: o servidor confirmou a batida (a fila a soltou), então os minutos dele
// mudaram e a tela que os mostra relê. Quem ouve não soma nada no aparelho.
export function useOnStudySessionDelivered(onDelivered: (item: QueuedStudySession) => void): void {
  const latest = useRef(onDelivered);
  useEffect(() => {
    latest.current = onDelivered;
  });
  useEffect(() => getStudyQueue()?.onDelivered((item) => latest.current(item)), []);
}
