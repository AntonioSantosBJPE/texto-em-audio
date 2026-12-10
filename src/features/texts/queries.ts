import { queryOptions } from '@tanstack/react-query';
import { getNewTextData, getText, getTexts } from './texts.server';

export const textKeys = {
  all: ['texts'] as const,
  list: () => [...textKeys.all, 'list'] as const,
  newData: () => [...textKeys.all, 'new-data'] as const,
  detail: (id: string) => [...textKeys.all, 'detail', id] as const,
};

export const textsQueryOptions = () => queryOptions({ queryKey: textKeys.list(), queryFn: () => getTexts() });

export const newTextDataQueryOptions = () =>
  queryOptions({ queryKey: textKeys.newData(), queryFn: () => getNewTextData() });

export const textQueryOptions = (id: string) =>
  queryOptions({ queryKey: textKeys.detail(id), queryFn: () => getText({ data: { id } }) });
