import { createFileRoute } from '@tanstack/react-router';
import { unravelSearch } from '@/features/study/schemas';

// Só o endereço e os parâmetros validados: a tela do Desvendar chega na fase 2 da 1.6 (o Detalhe já aponta para cá).
export const Route = createFileRoute('/_authed/textos/$textId/desvendar')({
  validateSearch: unravelSearch,
});
