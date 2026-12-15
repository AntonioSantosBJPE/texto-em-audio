import { useQueryClient } from '@tanstack/react-query';
import { useOnListenDelivered } from '@/shared/listen/use-listen-queue';
import { studyKeys } from './queries';

// O servidor confirmou uma escuta do texto aberto: a consulta de estudo busca o total novo (o contador não desce enquanto
// isso, ver `useListenCount`).
export function useRefreshStudyOnDelivery(textId: string) {
  const queryClient = useQueryClient();
  useOnListenDelivered((item) => {
    if (item.textId === textId) void queryClient.invalidateQueries({ queryKey: studyKeys.text(textId) });
  });
}
