import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { achievementKeys } from '@/shared/lib/achievement-keys';
import { useOnListenDelivered, useOnStudySessionDelivered } from '@/shared/listen/use-listen-queue';
import { getReviewQueue, type QueuedReview, useOnReviewDelivered } from '@/shared/review/review-queue';
import { todayKeys } from './queries';

// D4: o número é sempre o do servidor. O aviso de entrega só diz "o servidor tem coisa nova, releia": uma sessão de estudo
// (muda os minutos), uma escuta (muda as escutas e a ordem) ou respostas de card (mudam os cards de hoje). Nada soma no
// aparelho. A invalidação cancela a leitura em voo e começa outra, então a resposta velha não sobrescreve a nova.
export function useRefreshToday(pendingAtRead: readonly Pick<QueuedReview, 'id'>[]): void {
  const queryClient = useQueryClient();
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: todayKeys.all });
    void queryClient.invalidateQueries({ queryKey: achievementKeys.all });
  }, [queryClient]);
  useOnStudySessionDelivered(refresh);
  useOnListenDelivered(refresh);
  // Uma revisão deixa várias respostas na fila: relê uma vez, quando a rodada de envio acaba (inteira ou parada no meio).
  const waiting = useRef(false);
  useOnReviewDelivered(() => {
    const queue = getReviewQueue();
    if (queue === null || waiting.current) return;
    waiting.current = true;
    void queue.flush().then(() => {
      waiting.current = false;
      refresh();
    });
  });
  // Entregue enquanto a tela ainda lia (voltar da revisão antes de a resposta chegar): ninguém ouviu o aviso.
  useEffect(() => {
    const items = getReviewQueue()?.items() ?? [];
    if (pendingAtRead.some(({ id }) => !items.some((item) => item.id === id))) refresh();
  }, [pendingAtRead, refresh]);
}
