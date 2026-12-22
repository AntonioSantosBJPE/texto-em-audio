import { queryOptions } from '@tanstack/react-query';
import { clampSearch, isBlankSearch } from '@/domain/text-search';
import { retryQuery } from '@/shared/lib/query-retry';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { getNewTextData, getText, getTexts, searchTexts } from './texts.server';

export type NewTextData = Awaited<ReturnType<typeof getNewTextData>>;
export type TextForEdit = Awaited<ReturnType<typeof getText>>;

export const textKeys = {
  all: ['texts'] as const,
  list: () => [...textKeys.all, 'list'] as const,
  searches: () => [...textKeys.all, 'search'] as const,
  search: (term: string) => [...textKeys.searches(), term] as const,
  newData: () => [...textKeys.all, 'new-data'] as const,
  detail: textEntityKeys.edit,
  audios: (id: string) => [...textKeys.all, 'audios', id] as const,
};

export const textsQueryOptions = () =>
  queryOptions({ queryKey: textKeys.list(), queryFn: () => getTexts(), retry: false });

// A chave é o termo já normalizado: o resultado de um termo nunca é lido por outro.
export const searchTermKey = (raw: string) => (isBlankSearch(raw) ? '' : clampSearch(raw).replace(/\s+/g, ' ').trim());

export const searchQueryOptions = (term: string) =>
  queryOptions({
    queryKey: textKeys.search(term),
    queryFn: () => searchTexts({ data: { term } }),
    retry: false,
  });

export const newTextDataQueryOptions = () =>
  queryOptions({ queryKey: textKeys.newData(), queryFn: () => getNewTextData() });

export const textQueryOptions = (id: string) =>
  queryOptions({ queryKey: textKeys.detail(id), queryFn: () => getText({ data: { id } }) });

// As duas rotas do cadastro (novo e editar) montam a mesma tela: uma consulta só, com a chave de cada caso.
export const editorSourceQueryOptions = (textId: string | undefined) =>
  queryOptions({
    queryKey: textId === undefined ? textKeys.newData() : textKeys.detail(textId),
    queryFn: (): Promise<NewTextData | TextForEdit> =>
      textId === undefined ? getNewTextData() : getText({ data: { id: textId } }),
    retry: retryQuery,
  });
