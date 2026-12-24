import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { useOnListenDelivered, useOnStudySessionDelivered } from '@/shared/listen/use-listen-queue';
import { useOnReviewDelivered } from '@/shared/review/review-queue';
import { getWordQueue } from '@/shared/words/word-queue';
import { progressKeys } from './queries';

// Com a tela aberta, o que sai do aparelho (sessão, escuta, resposta, palavra) muda os números dela.
export function useRefreshProgress(): void {
  const queryClient = useQueryClient();
  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: progressKeys.all }), [queryClient]);
  useOnStudySessionDelivered(refresh);
  useOnListenDelivered(refresh);
  useOnReviewDelivered(refresh);
  useEffect(() => getWordQueue()?.onSettled(refresh), [refresh]);
}
