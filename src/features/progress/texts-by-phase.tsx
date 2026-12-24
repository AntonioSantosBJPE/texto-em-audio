import type { ProgressData } from '@/domain/progress/contract';
import { PHASES, type Phase } from '@/domain/texts';
import { StatusBar } from '@/shared/components/status-bar';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { ASIDE_TEXT, Missing, Panel } from './panel';

const FILL: Record<Phase, { bar: string; dot: string }> = {
  new: { bar: 'fill-phase-novo', dot: 'bg-phase-novo' },
  unraveling: { bar: 'fill-phase-desvendar', dot: 'bg-phase-desvendar' },
  practicing: { bar: 'fill-phase-praticar', dot: 'bg-phase-praticar' },
  mastering: { bar: 'fill-phase-dominar', dot: 'bg-phase-dominar' },
  done: { bar: 'fill-phase-concluido', dot: 'bg-phase-concluido' },
};

// D10: a situação de hoje, qualquer que seja o período.
export function TextsByPhase({ texts }: { texts: ProgressData['texts'] }) {
  const total = PHASES.reduce((sum, phase) => sum + texts[phase], 0);
  return (
    <Panel
      title="Textos por fase"
      aside={total > 0 && <span className={ASIDE_TEXT}>{total === 1 ? '1 texto' : `${total} textos`} · hoje</span>}
    >
      {total === 0 ? (
        <Missing>Nenhum texto ainda.</Missing>
      ) : (
        <>
          <StatusBar
            segments={PHASES.map((phase) => ({ key: phase, value: texts[phase], className: FILL[phase].bar }))}
            total={total}
            className="mb-3.5 h-[22px] rounded-md"
          />
          <ul className="grid gap-[7px]">
            {PHASES.map((phase) => (
              <li key={phase} className="flex items-center gap-2.5 text-[13.5px]">
                <i aria-hidden="true" className={cn('size-3 rounded-[3px]', FILL[phase].dot)} />
                <span className="flex-1">{PHASE_INFO[phase].label}</span>
                <b className="font-mono text-[12.5px] font-semibold">{texts[phase]}</b>
                <small className="w-[38px] text-right font-mono text-[11.5px] font-medium text-muted-foreground">
                  {Math.round((texts[phase] / total) * 100)}%
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
