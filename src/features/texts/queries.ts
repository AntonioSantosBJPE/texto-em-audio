import { queryOptions } from '@tanstack/react-query';
import { getNewTextData, getText, getTexts } from './texts.server';

export type NewTextData = Awaited<ReturnType<typeof getNewTextData>>;
export type TextForEdit = Awaited<ReturnType<typeof getText>>;

export const textKeys = {
  all: ['texts'] as const,
  list: () => [...textKeys.all, 'list'] as const,
  newData: () => [...textKeys.all, 'new-data'] as const,
  detail: (id: string) => [...textKeys.all, 'detail', id] as const,
};

export const textsQueryOptions = () =>
  queryOptions({ queryKey: textKeys.list(), queryFn: () => getTexts(), retry: false });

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
  });
