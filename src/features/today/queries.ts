import { queryOptions } from '@tanstack/react-query';
import { readWithPendingReviews } from '@/shared/review/review-queue';
import { getToday } from './today.server';

// Uma visão do dia numa chave só (design 1): nenhuma outra tela lê esta consulta.
export const todayKeys = { all: ['today'] as const };

export const todayQueryOptions = () =>
  queryOptions({
    queryKey: todayKeys.all,
    queryFn: () => readWithPendingReviews(() => getToday({ data: {} })),
    retry: false,
    // O `staleTime` de 30 s do app faria um retorno rápido não rereler; aqui sempre relê ao voltar o foco (design 3.5).
    refetchOnWindowFocus: 'always',
  });
