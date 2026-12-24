import type { Grouping } from '@/domain/progress/search';
import type { ProgressSummary } from '@/domain/progress/summary';
import { BarChart } from '@/shared/components/chart/bar-chart';
import { columnLabel, columnTitle } from './format';
import { ASIDE_TEXT, Missing, Panel } from './panel';

const PER: Record<Grouping, string> = { day: 'dia', week: 'semana', month: 'mês' };

const answered = (count: number) => (count === 0 ? 'sem respostas' : count === 1 ? '1 resposta' : `${count} respostas`);

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <li className="min-w-0 rounded-[10px] bg-background px-3 py-2.5">
      <b className="block font-read text-xl leading-[1.1] font-medium whitespace-nowrap desk:text-2xl">{value}</b>
      <span className="block font-mono text-[11px] leading-[1.35] font-medium text-muted-foreground">{label}</span>
    </li>
  );
}

export function CardAnswers({ cards, tagged }: { cards: ProgressSummary['cards']; tagged: boolean }) {
  const { grouping, columns, answers, retention, total, mature } = cards;
  const none = answers === 0 && total === 0;
  return (
    <Panel
      title="Cards"
      aside={!none && <span className={ASIDE_TEXT}>respostas por {PER[grouping]}</span>}
      className="min-h-[264px]"
    >
      {none ? (
        <Missing>Nenhuma resposta ainda. Revise cards para ver seus números.</Missing>
      ) : (
        <>
          {answers === 0 ? (
            <Missing>Nenhuma resposta neste período.</Missing>
          ) : (
            <BarChart
              label={tagged ? 'Respostas dos cards da tag' : 'Respostas dos cards'}
              height="h-[84px]"
              format={(value) => String(Math.round(value))}
              columns={columns.map((column) => ({
                key: column.start,
                label: columnLabel(column.start, grouping),
                value: column.answers,
                tone: 'neutral',
                tip: { title: columnTitle(column, grouping), text: answered(column.answers) },
              }))}
            />
          )}
          <ul aria-label="Resumo dos cards" className="mt-3 grid grid-cols-2 gap-2.5">
            {/* Sem primeira resposta no período não há acerto a mostrar. */}
            <Stat value={retention === null ? '—' : `${retention}%`} label="de acerto no período" />
            <Stat value={`${mature} / ${total}`} label="cards maduros hoje" />
          </ul>
        </>
      )}
    </Panel>
  );
}
