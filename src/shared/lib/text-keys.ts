// O texto tem uma raiz só no Query; cada formato (edição, estudo) é uma visão dela. Invalidar ou remover a raiz atinge
// as duas por prefixo, sem que uma feature conheça a chave da outra.
export const textEntityKeys = {
  text: (id: string) => ['text', id] as const,
  edit: (id: string) => ['text', id, 'edit'] as const,
  study: (id: string) => ['text', id, 'study'] as const,
};
