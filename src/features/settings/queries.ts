import { queryOptions } from '@tanstack/react-query';
import { getSettings } from './settings.server';

export const settingsQueryOptions = () =>
  queryOptions({
    queryKey: ['settings'] as const,
    queryFn: () => getSettings(),
  });
