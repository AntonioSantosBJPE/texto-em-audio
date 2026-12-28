import type { TodayOther } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { listensLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { Badge } from '@/shared/ui/badge';
import { TextRow } from './text-row';

// D7: até 4 textos em andamento.
export function OthersList({ others }: { others: readonly TodayOther[] }) {
  return (
    <section>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">Outros em andamento</SectionLabel>
      <ul className="m-0 grid list-none gap-2 p-0">
        {others.map((text) => {
          const phase = PHASE_INFO[text.phase];
          return (
            <li key={text.textId}>
              <TextRow text={text}>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant={phase.variant}>{phase.label}</Badge>
                  <span className="font-mono text-[11.5px] text-muted-foreground">{listensLabel(text.listens)}</span>
                </span>
              </TextRow>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
