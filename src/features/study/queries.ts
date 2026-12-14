import { queryOptions } from '@tanstack/react-query';
import { getStudyText } from './study.server';

export const studyKeys = {
  all: ['study'] as const,
  text: (id: string) => [...studyKeys.all, 'text', id] as const,
};

// Uma consulta só para o Detalhe e o Desvendar. A edição (feature texts) salva sem conhecer esta chave, então quem abre a
// tela busca a versão atual no loader, com `fetchQuery({ ...studyTextQueryOptions(id), staleTime: 0 })` e `gcTime: 0` na
// rota, como a edição e a lista fazem. Sem retry: o aviso de falha não espera as tentativas.
export const studyTextQueryOptions = (id: string) =>
  queryOptions({ queryKey: studyKeys.text(id), queryFn: () => getStudyText({ data: { id } }), retry: false });
