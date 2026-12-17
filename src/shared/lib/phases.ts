import type { StudyMode } from '@/domain/phase';
import type { StudyListens } from '@/domain/study';
import type { Phase } from '@/domain/texts';

type BadgeVariant = 'novo' | 'desvendar' | 'praticar' | 'dominar' | 'concluido';

// `label` é a etiqueta do texto ("Praticando"); `activity` é o nome da atividade ("Praticar"), usado nos botões, no contador e no histórico.
export const PHASE_INFO: Record<Phase, { label: string; activity: string; variant: BadgeVariant; filled: number }> = {
  new: { label: 'Novo', activity: 'Novo', variant: 'novo', filled: 0 },
  unraveling: { label: 'Desvendando', activity: 'Desvendar', variant: 'desvendar', filled: 1 },
  practicing: { label: 'Praticando', activity: 'Praticar', variant: 'praticar', filled: 2 },
  mastering: { label: 'Dominando', activity: 'Dominar', variant: 'dominar', filled: 3 },
  done: { label: 'Concluído', activity: 'Concluído', variant: 'concluido', filled: 4 },
};

// O nome do modo de estudo, nos botões e no seletor.
export const MODE_LABEL: Record<StudyMode, string> = {
  unravel: 'Desvendar',
  practice: 'Praticar',
  dominate: 'Dominar',
};

// "Praticar: 23 · Dominar: 41": só com escuta em mais de uma fase (D16).
export function listenSplit(listens: StudyListens): string | null {
  if (listens.byPhase.length < 2) return null;
  return listens.byPhase.map((item) => `${PHASE_INFO[item.phase].activity}: ${item.count}`).join(' · ');
}
