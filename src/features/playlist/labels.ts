import type { Criterion } from '@/domain/playlist';
import { PHASES } from '@/domain/texts';
import { textsLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';

// "Concluídos + Dominando", "#viagem + #casa" ou "3 textos escolhidos": o que montou a fila, no topo da vista "Tocando".
export function criterionLabel(criterion: Criterion): string {
  if (criterion.mode === 'phase') {
    return PHASES.filter((phase) => criterion.phases.includes(phase))
      .map((phase) => (phase === 'done' ? 'Concluídos' : PHASE_INFO[phase].label))
      .join(' + ');
  }
  if (criterion.mode === 'tags') return criterion.tags.map((name) => `#${name}`).join(' + ');
  return `${textsLabel(criterion.numbers.length)} escolhidos`;
}
