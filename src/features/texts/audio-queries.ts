import { queryOptions } from '@tanstack/react-query';
import { getTextAudios } from './audio.server';
import { textKeys } from './queries';

// Os áudios do texto ficam numa consulta própria: o envio não passa pelo Salvar (spec 1.3, Dados).
export const textAudiosQueryOptions = (textId: string) =>
  queryOptions({ queryKey: textKeys.audios(textId), queryFn: () => getTextAudios({ data: { textId } }) });
