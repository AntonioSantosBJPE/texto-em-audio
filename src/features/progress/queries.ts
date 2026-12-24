import { queryOptions } from '@tanstack/react-query';
import { getProgress } from './progress.server';

// O período não entra na chave: uma leitura só serve aos quatro (design 3.1, 2.1).
export const progressKeys = {
  all: ['progress'] as const,
  data: (tag: string | null) => [...progressKeys.all, tag] as const,
};

export const progressQueryOptions = (tag: string | null) =>
  queryOptions({
    queryKey: progressKeys.data(tag),
    queryFn: () => getProgress({ data: tag === null ? {} : { tag } }),
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
