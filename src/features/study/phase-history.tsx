import { formatHistoryDate, type HistoryEntry, historyEntries } from '@/domain/phase';
import type { StudyText } from '@/domain/study';
import type { Phase } from '@/domain/texts';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';

// A cor da bolinha é por classe, não por `style=` (a CSP barra o atributo vindo do HTML do servidor).
const DOT: Record<Phase, string> = {
  new: 'before:bg-muted-foreground',
  unraveling: 'before:bg-phase-desvendar',
  practicing: 'before:bg-phase-praticar',
  mastering: 'before:bg-phase-dominar',
  done: 'before:bg-phase-concluido',
};

function Title({ entry }: { entry: HistoryEntry }) {
  if (entry.kind === 'created') return <b className="font-semibold">Cadastrado</b>;
  const activity = PHASE_INFO[entry.phase].activity;
  if (entry.kind === 'started') {
    return (
      <>
        <b className="font-semibold">{activity}</b> iniciado
      </>
    );
  }
  return (
    <>
      <b className="font-semibold">{entry.kind === 'back' ? `Voltou para ${activity}` : activity}</b>
      {entry.assessment !== null && ` · entendimento ${entry.assessment}%`}
    </>
  );
}

// As mudanças de fase, da mais nova para a mais velha, e o cadastro por último (D17).
export function PhaseHistory({
  text,
  now,
}: {
  text: Pick<StudyText, 'createdAt' | 'phaseChanges' | 'timezone'>;
  now: string;
}) {
  const entries = historyEntries(text.phaseChanges, text.createdAt);
  return (
    <section aria-labelledby="phase-history-title">
      <h2
        id="phase-history-title"
        className="mt-1 mb-2.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
      >
        Histórico
      </h2>
      <ol className="relative m-0 grid list-none gap-0 p-0 pl-[18px] before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-[1.5px] before:bg-border before:content-['']">
        {entries.map((entry) => (
          <li
            key={entry.key}
            className={cn(
              "relative py-1.5 pb-2.5 text-[13.5px] before:absolute before:top-[11px] before:-left-[17px] before:size-2.5 before:rounded-full before:shadow-[0_0_0_3px_var(--background)] before:content-['']",
              entry.phase === null ? 'before:bg-muted-foreground' : DOT[entry.phase],
            )}
          >
            <Title entry={entry} />
            <span className="block font-mono text-[11px] font-medium text-muted-foreground">
              {formatHistoryDate(entry.at, now, text.timezone)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
