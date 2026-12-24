import type { ProgressSummary } from '@/domain/progress/summary';
import { LineChart } from '@/shared/components/chart/line-chart';
import { dayLong, dayShort, dayWithYear } from './format';
import { ASIDE_TEXT, Missing, Panel } from './panel';

const known = (count: number) => (count === 1 ? '1 palavra conhecida' : `${count} palavras conhecidas`);

export function KnownWords({ words }: { words: ProgressSummary['words'] }) {
  const { series, historyStart, startsAtHistory } = words;
  const single = series.length === 1 ? series[0] : undefined;
  // D12: antes do histórico não há curva; a tela diz desde quando há.
  const aside =
    historyStart === null
      ? undefined
      : startsAtHistory || single !== undefined
        ? `histórico desde ${dayWithYear(historyStart)}`
        : 'por dia';
  return (
    <Panel
      title="Palavras conhecidas"
      aside={aside !== undefined && <span className={ASIDE_TEXT}>{aside}</span>}
      className="min-h-[240px] desk:min-h-[264px]"
    >
      {historyStart === null ? (
        <Missing>Nenhuma palavra marcada ainda. Faça a triagem de um texto.</Missing>
      ) : series.every((point) => point.known === 0) ? (
        <Missing>Nenhuma palavra conhecida neste período.</Missing>
      ) : single !== undefined ? (
        <Missing>
          <b className="block font-read text-[34px] font-medium text-foreground">{single.known}</b>A curva aparece a
          partir do segundo dia de histórico.
        </Missing>
      ) : (
        <LineChart
          label="Palavras conhecidas"
          height="h-[144px] desk:h-[164px]"
          points={series.map((point) => ({
            key: point.day,
            label: dayShort(point.day),
            value: point.known,
            tip: { title: dayLong(point.day), text: known(point.known) },
          }))}
        />
      )}
    </Panel>
  );
}
