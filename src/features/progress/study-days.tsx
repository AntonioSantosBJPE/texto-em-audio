import type { HeatDay, ProgressSummary } from '@/domain/progress/summary';
import { minutesFromSeconds } from '@/domain/today';
import { cn } from '@/shared/lib/utils';
import { dayLong, dayOfMonth, formatStudy, monthName } from './format';
import { HeatMap } from './heat-map';
import { ASIDE_TEXT, Panel } from './panel';

// Um rótulo por semana, só quando o mês muda; o primeiro some se a semana já começa no fim do mês.
function monthLabels(days: readonly HeatDay[]): string[] {
  const mondays = days.filter((_, index) => index % 7 === 0).map((item) => item.day);
  return mondays.map((day, week) => {
    const month = monthName(day);
    const before = mondays[week - 1];
    if (before === undefined) return dayOfMonth(day) > 14 ? '' : month;
    return monthName(before) === month ? '' : month;
  });
}

function tipText({ seconds, met, goalMinutes }: HeatDay, tagged: boolean): string {
  if (seconds <= 0) return 'sem estudo';
  const study = formatStudy(minutesFromSeconds(seconds));
  if (tagged) return study;
  return `${study} · ${met ? 'meta batida' : `meta ${formatStudy(goalMinutes)}`}`;
}

export function StudyDays({ summary, tagged }: { summary: ProgressSummary; tagged: boolean }) {
  const { heat, streak } = summary;
  const stats = [
    [heat.studiedDays, 'dias com estudo'],
    ...(heat.metDays === null ? [] : [[heat.metDays, 'dias com meta'] as const]),
    ...(streak === null
      ? []
      : [[streak.current, 'ofensiva atual'] as const, [streak.longest, 'maior ofensiva'] as const]),
  ] as const;
  return (
    <Panel title="Dias estudados" aside={<span className={ASIDE_TEXT}>últimas 13 semanas</span>}>
      <div className="flex flex-col gap-x-[26px] gap-y-4 desk:flex-row desk:items-start">
        <div className="w-full min-w-0 desk:max-w-[390px]">
          <HeatMap
            label="Dias estudados"
            months={monthLabels(heat.days)}
            goalMark={!tagged}
            days={heat.days.map((item) => ({
              key: item.day,
              level: item.level,
              tip: { title: dayLong(item.day), text: tipText(item, tagged) },
            }))}
          />
          {heat.studiedDays === 0 && (
            <p className="mt-2 text-[13.5px] text-muted-foreground">Nenhum estudo nas últimas 13 semanas.</p>
          )}
        </div>
        <ul
          aria-label="Resumo dos dias"
          // Com um número só (tag), o bloco fica do tamanho dele em vez de esticar.
          className={cn(
            'grid gap-2.5',
            stats.length === 1 ? 'self-start' : 'grid-cols-2 desk:flex-1 desk:self-stretch',
          )}
        >
          {stats.map(([value, label]) => (
            <li
              key={label}
              className="grid content-center rounded-xl bg-background px-3 py-[9px] desk:px-[18px] desk:py-3"
            >
              <b className="font-read text-[25px] leading-[1.1] font-medium desk:text-[34px]">{value}</b>
              <span className="font-mono text-[11px] font-medium text-muted-foreground desk:text-xs">{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
