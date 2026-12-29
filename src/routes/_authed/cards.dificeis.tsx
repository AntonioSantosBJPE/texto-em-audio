import { createFileRoute } from '@tanstack/react-router';
import { parseScope, scopeParams } from '@/domain/review-scope';
import { HardPage } from '@/features/cards/hard-page';

export const Route = createFileRoute('/_authed/cards/dificeis')({
  // O mesmo filtro de Cards na URL; valor inválido é ignorado (domain/review-scope).
  validateSearch: (raw: Record<string, unknown>) => scopeParams(parseScope(raw)),
  component: HardPage,
});
