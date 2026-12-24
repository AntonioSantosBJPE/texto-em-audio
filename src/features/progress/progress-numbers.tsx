import type { ProgressData } from '@/domain/progress/contract';
import type { ProgressSummary } from '@/domain/progress/summary';
import { StatusBar } from '@/shared/components/status-bar';
import { cn } from '@/shared/lib/utils';
import { countTexts, dayWithYear, formatAudio, studyTime } from './format';

// A faixa da tag (D15): o que dela já foi concluído e conhecido.
export function TagBand({ data, summary }: { data: ProgressData; summary: ProgressSummary }) {
  const { completedTexts, totalTexts } = summary.totals;
  const { percent } = data.words;
  return (
    <section
      aria-label={`Tag ${data.tag ?? ''}`}
      className="grid items-center gap-x-[18px] gap-y-1 rounded-[14px] border border-border bg-card px-[18px] py-3 desk:grid-cols-[auto_minmax(0,1fr)]"
    >
      <p className="font-read text-[19px] font-medium">
        {completedTexts}/{countTexts(totalTexts)} {totalTexts === 1 ? 'concluído' : 'concluídos'}
        {percent !== null && ` · ${percent}% das palavras conhecidas`}
      </p>
      <StatusBar segments={[{ key: 'done', value: completedTexts, className: 'fill-foreground' }]} total={totalTexts} />
      {/* D17: a revisão de cards não é de texto nenhum, então não entra na conta da tag. */}
      <p className="text-[13px] text-muted-foreground desk:col-span-2">
        Tempo de estudo sem o tempo de revisão de cards.
      </p>
    </section>
  );
}

function wordsNote({ now, change, historyStart }: ProgressSummary['words']): string {
  if (historyStart === null && now === 0) return 'nenhuma marcada';
  // D11: em "Tudo" não há de onde contar; diz desde quando há histórico.
  if (change === null) return historyStart === null ? 'sem histórico' : `desde ${dayWithYear(historyStart)}`;
  return `${change < 0 ? '−' : '+'}${Math.abs(change)} no período`;
}

export function ProgressNumbers({ summary }: { summary: ProgressSummary }) {
  const { totals, words } = summary;
  const audio = formatAudio(totals.audioMs);
  // Houve estudo e a média arredonda para zero: "0 min/dia" diria que não houve.
  const average =
    totals.averageMinutes === 0 && totals.seconds > 0 ? 'menos de 1 min/dia' : `média ${totals.averageMinutes} min/dia`;
  const tiles = [
    ['Tempo de estudo', studyTime(totals.seconds), average],
    ['Escutas', String(totals.listens), 'áudio completo'],
    // A unidade "h" sai menor que o número.
    ['Horas de áudio', audio, 'das escutas', audio.endsWith('h') ? 'h' : undefined],
    ['Palavras conhecidas', String(words.now), wordsNote(words)],
    ['Textos concluídos', String(totals.completedTexts), `de ${countTexts(totals.totalTexts)}`],
  ] as const;
  return (
    <ul aria-label="Números" className="grid grid-cols-2 gap-2 desk:grid-cols-5 desk:gap-2.5">
      {tiles.map(([label, value, note, unit]) => (
        <li
          key={label}
          className="min-h-24 min-w-0 rounded-[14px] border border-border bg-card px-3 pt-[11px] pb-2.5 max-desk:last:col-span-2 desk:min-h-[108px] desk:px-3.5 desk:pt-3.5"
        >
          <span className="block font-mono text-[10px] leading-[1.3] font-semibold tracking-[0.02em] text-muted-foreground uppercase desk:text-[11px] desk:tracking-[0.06em]">
            {label}
          </span>
          <b
            className={cn(
              'mt-1.5 mb-0.5 block font-read text-[25px] leading-[1.1] font-medium tracking-tight desk:mt-2 desk:mb-1 desk:text-3xl',
              // "menos de 1min" não cabe no cartão estreito em tamanho cheio.
              value.length > 8 ? 'text-xl desk:text-2xl' : 'whitespace-nowrap',
            )}
          >
            {unit === 'h' ? value.slice(0, -1) : value}
            {unit === 'h' && (
              <small className="ml-0.5 font-mono text-sm font-medium tracking-normal text-muted-foreground">h</small>
            )}
          </b>
          <span className="block font-mono text-[10.5px] font-medium text-muted-foreground desk:text-[11.5px]">
            {note}
          </span>
        </li>
      ))}
    </ul>
  );
}
