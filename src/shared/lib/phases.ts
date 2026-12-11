import type { Phase } from '@/domain/texts';

type BadgeVariant = 'novo' | 'desvendar' | 'praticar' | 'dominar' | 'concluido';

export const PHASE_INFO: Record<Phase, { label: string; variant: BadgeVariant; filled: number }> = {
  new: { label: 'Novo', variant: 'novo', filled: 0 },
  unraveling: { label: 'Desvendando', variant: 'desvendar', filled: 1 },
  practicing: { label: 'Praticando', variant: 'praticar', filled: 2 },
  mastering: { label: 'Dominando', variant: 'dominar', filled: 3 },
  done: { label: 'Concluído', variant: 'concluido', filled: 4 },
};
