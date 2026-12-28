import { useQueryClient } from '@tanstack/react-query';
import { achievementKeys } from '@/shared/lib/achievement-keys';
import { useOnListenDelivered, useOnStudySessionDelivered } from '@/shared/listen/use-listen-queue';
import { todayKeys } from './queries';

// D4: o número é sempre o do servidor. O aviso de entrega só diz "o servidor tem coisa nova, releia": uma sessão de estudo
// (muda os minutos) ou uma escuta (muda as escutas e a ordem). Nada soma no aparelho. A invalidação cancela a leitura em
// voo e começa outra, então a resposta velha não sobrescreve a nova.
export function useRefreshToday(): void {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: todayKeys.all });
    void queryClient.invalidateQueries({ queryKey: achievementKeys.all });
  };
  useOnStudySessionDelivered(refresh);
  useOnListenDelivered(refresh);
}
