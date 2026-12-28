import { queryOptions } from '@tanstack/react-query';
import { achievementKeys } from '@/shared/lib/achievement-keys';
import { syncAchievements } from './achievements.server';

// A leitura também confere e grava o que falta (D13); repetir não cria nada.
export const achievementsQueryOptions = () =>
  queryOptions({
    queryKey: achievementKeys.all,
    queryFn: () => syncAchievements({ data: {} }),
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
