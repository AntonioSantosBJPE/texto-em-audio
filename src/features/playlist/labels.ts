import type { Criterion } from '@/domain/playlist';
import { PHASES } from '@/domain/texts';
import { PHASE_INFO } from '@/shared/lib/phases';

export const numberLabel = (number: number) => String(number).padStart(3, '0');

// "8 min" ou "45 s": o protótipo mostra segundos abaixo de um minuto e meio.
export function totalLabel(durationMs: number): string {
  const seconds = durationMs / 1000;
  return seconds < 90 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`;
}

export const textsLabel = (count: number) => (count === 1 ? '1 texto' : `${count} textos`);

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
